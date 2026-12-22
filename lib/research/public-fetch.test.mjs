import http from "node:http";
import { EventEmitter } from "node:events";
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { createPublicFetch } from "./public-fetch.ts";

const options = () => ({ maxBytes: 10, signal: AbortSignal.timeout(2000) });
const publicAddress = { address: "93.184.216.34", family: 4 };
const privateAddress = { address: "127.0.0.1", family: 4 };

function incoming(statusCode, chunks = [], headers = {}) {
  return Object.assign(Readable.from(chunks), { statusCode, headers });
}

test("passes the vetted address to the transport after a single DNS resolution", async () => {
  let lookups = 0;
  const fetchSource = createPublicFetch(async () => [++lookups === 1 ? publicAddress : privateAddress], async (url, address) => {
    assert.equal(url.hostname, "example.com");
    assert.deepEqual(address, publicAddress);
    return incoming(200, ["ok"]);
  });
  assert.equal(await (await fetchSource("https://example.com", options())).text(), "ok");
  assert.equal(lookups, 1);
});

test("rejects mixed addresses and checks each redirect before opening it", async () => {
  let opens = 0;
  const fetchSource = createPublicFetch(async (host) => host === "example.com" ? [publicAddress] : [publicAddress, privateAddress], async () => {
    opens += 1;
    return incoming(302, [], { location: "https://redirect.example" });
  });
  await assert.rejects(fetchSource("https://example.com", options()), /private or reserved/);
  assert.equal(opens, 1);
  await assert.rejects(fetchSource("https://redirect.example", options()), /private or reserved/);
  assert.equal(opens, 1);
});

test("rejects invalid scheme, credentials, port, address, downgrade and credential redirects", async () => {
  const fetchSource = createPublicFetch(async () => [publicAddress], async () => incoming(302, [], { location: "http://elsewhere.example" }));
  for (const url of ["file:///etc/hosts", "https://user@example.com", "https://example.com:8080", "http://[::ffff:127.0.0.1]", "http://[::1]", "http://[::]", "http://[2001::1]"]) {
    await assert.rejects(fetchSource(url, options()));
  }
  await assert.rejects(fetchSource("https://example.com", options()), /downgrade/);
  await assert.rejects(fetchSource("https://example.com", { ...options(), headers: { Authorization: "Bearer fixture" } }), /redirect rejected/);
});

test("stops streaming an oversized response without a declared content length", async () => {
  let consumed = 0;
  async function* chunks() {
    for (let index = 0; index < 10; index += 1) {
      consumed += 1;
      yield Buffer.alloc(6);
    }
  }
  const stream = incoming(200, chunks());
  const fetchSource = createPublicFetch(async () => [publicAddress], async () => stream);
  await assert.rejects(fetchSource("https://example.com", options()), /size limit/);
  assert.ok(consumed < 10);
  assert.equal(stream.destroyed, true);
});

test("decompresses bounded gzip feeds and enforces the limit on expanded bytes", async () => {
  const fetchSource = createPublicFetch(async () => [publicAddress], async () => incoming(200, [gzipSync("feed data")], {
    "content-encoding": "gzip",
  }));
  assert.equal(await (await fetchSource("https://example.com", { ...options(), maxBytes: 32 })).text(), "feed data");

  const large = createPublicFetch(async () => [publicAddress], async () => incoming(200, [gzipSync("x".repeat(100))], {
    "content-encoding": "gzip",
  }));
  await assert.rejects(large("https://example.com", { ...options(), maxBytes: 32 }), /size limit/);
});

test("native transport retains the hostname and pins the socket lookup to the vetted address", async (t) => {
  t.mock.method(http, "request", (url, config, callback) => {
    assert.equal(url.hostname, "example.com");
    assert.equal(config.agent, false);
    assert.equal(config.family, publicAddress.family);
    config.lookup(url.hostname, {}, (error, address, family) => {
      assert.equal(error, null);
      assert.equal(address, publicAddress.address);
      assert.equal(family, publicAddress.family);
    });
    return Object.assign(new EventEmitter(), { end: () => callback(incoming(200, ["ok"])) });
  });
  const fetchSource = createPublicFetch(async () => [publicAddress]);
  assert.equal(await (await fetchSource("http://example.com", options())).text(), "ok");
});
test("DNS deadline rejects promptly and never opens a socket after late resolution", async () => {
  const controller = new AbortController();
  let resolveLate;
  let opened = false;
  const fetchSource = createPublicFetch(() => new Promise((resolve) => { resolveLate = resolve; }), async () => {
    opened = true;
    return incoming(200);
  });
  const pending = fetchSource("https://example.com", { ...options(), signal: controller.signal });
  controller.abort(new Error("fixture deadline"));
  await assert.rejects(pending, /timed out or was cancelled/);
  resolveLate([publicAddress]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(opened, false);
});

for (const phase of ["connection", "TLS handshake", "headers", "body"]) {
  test("passes the total deadline to the native transport during " + phase, async (t) => {
    const controller = new AbortController();
    const https = (await import("node:https")).default;
    const stream = new Readable({ read() {} });
    Object.assign(stream, { statusCode: 200, headers: {} });
    const transportEntered = Promise.withResolvers();
    t.mock.method(https, "request", (_url, config, callback) => {
      const request = new EventEmitter();
      request.end = () => {
        config.signal.addEventListener("abort", () => {
          if (phase === "body") stream.destroy(config.signal.reason);
          else request.emit("error", config.signal.reason);
        }, { once: true });
        if (phase === "body") callback(stream);
        transportEntered.resolve();
      };
      return request;
    });
    const fetchSource = createPublicFetch(async () => [publicAddress]);
    const pending = fetchSource("https://example.com", { ...options(), signal: controller.signal });
    await transportEntered.promise;
    controller.abort(new Error("fixture deadline"));
    await assert.rejects(pending, /fixture deadline/);
    if (phase === "body") assert.equal(stream.destroyed, true);
  });
}

test("preserves bounded media metadata without forwarding upstream cookies", async () => {
  const fetchSource = createPublicFetch(async () => [publicAddress], async () => incoming(200, ["image"], {
    "content-type": "image/png",
    "set-cookie": ["fixture=one"],
  }));
  const response = await fetchSource("https://example.com", options());
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(response.headers.has("set-cookie"), false);
  assert.equal(await response.text(), "image");
});

for (const phase of ["TLS handshake", "headers", "body"]) {
  test("native socket aborts while waiting for " + phase, async (t) => {
    const tls = phase === "TLS handshake";
    const transport = tls ? (await import("node:https")).default : http;
    const tcp = (await import("node:net")).default;
    const reached = Promise.withResolvers();
    const server = tls ? tcp.createServer(() => reached.resolve()) : http.createServer((_request, response) => {
      if (phase === "body") {
        response.writeHead(200, { "Content-Type": "text/plain" });
        response.write("first chunk");
      }
      reached.resolve();
    });
    const sockets = new Set();
    server.on("connection", (socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
    });
    t.after(async () => {
      for (const socket of sockets) socket.destroy();
      if (server.listening) await new Promise((resolve) => server.close(resolve));
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const nativeRequest = transport.request;
    t.mock.method(transport, "request", (_url, config, callback) =>
      nativeRequest(new URL((tls ? "https" : "http") + "://127.0.0.1:" + server.address().port), config, callback));
    const fetchSource = createPublicFetch(async () => [publicAddress]);
    const controller = new AbortController();
    const pending = fetchSource((tls ? "https" : "http") + "://example.com", {
      ...options(),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)]),
    });
    await Promise.race([reached.promise, pending]);
    controller.abort(new Error("fixture deadline"));
    await assert.rejects(pending, /abort|deadline/i);
  });
}
