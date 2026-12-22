import dns from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import net from "node:net";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

type Address = { address: string; family: number };

type Options = {
  maxBytes: number;
  signal: AbortSignal;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  body?: string;
  allowedHosts?: readonly string[];
  allowRedirects?: boolean;
};

function ipv4ToNumber(address: string) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3]) >>> 0;
}

function isPrivateOrReservedIp(address: string) {
  const family = net.isIP(address);
  if (family === 4) {
    const value = ipv4ToNumber(address);
    if (value === null) return true;
    const inRange = (start: number, end: number) => value >= start && value <= end;
    return (
      inRange(0x00000000, 0x00ffffff) || // 0.0.0.0/8
      inRange(0x0a000000, 0x0affffff) || // 10.0.0.0/8
      inRange(0x64400000, 0x647fffff) || // 100.64.0.0/10
      inRange(0x7f000000, 0x7fffffff) || // 127.0.0.0/8
      inRange(0xa9fe0000, 0xa9feffff) || // 169.254.0.0/16
      inRange(0xac100000, 0xac1fffff) || // 172.16.0.0/12
      inRange(0xc0000000, 0xc00000ff) || // 192.0.0.0/24
      inRange(0xc0a80000, 0xc0a8ffff) || // 192.168.0.0/16
      inRange(0xc6120000, 0xc613ffff) || // 198.18.0.0/15
      inRange(0xc6336400, 0xc63364ff) || // 198.51.100.0/24
      inRange(0xcb007100, 0xcb0071ff) || // 203.0.113.0/24
      inRange(0xe0000000, 0xffffffff)    // multicast/reserved
    );
  }

  if (family === 6) {
    const normalized = new URL("http://[" + address + "]").hostname.slice(1, -1);
    const [first, second] = normalized.split(":").map((part) => Number.parseInt(part || "0", 16));
    return !(first >= 0x2000 && first <= 0x3fff) ||
      (first === 0x2001 && (second < 0x0200 || second === 0x0db8)) ||
      first === 0x2002 || normalized.startsWith("3fff:");
  }

  return true;
}

async function resolvePublicAddress(url: URL, resolve = dns.lookup): Promise<Address> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Unsupported outbound URL scheme.");
  if (url.username || url.password || url.port) throw new Error("Outbound URL credentials and nonstandard ports are forbidden.");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!net.isIP(hostname) && (!hostname.includes(".") || hostname.endsWith(".localhost") ||
      !hostname.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) {
    throw new Error("Invalid outbound hostname.");
  }
  const family = net.isIP(hostname);
  const addresses = family ? [{ address: hostname, family }] : await resolve(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateOrReservedIp(address))) {
    throw new Error("Outbound URL resolves to a private or reserved address.");
  }
  return addresses[0];
}

export async function assertPublicUrl(value: string) {
  await resolvePublicAddress(new URL(value));
}

function withDeadline<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("Outbound request timed out or was cancelled.", { cause: signal.reason }));
    signal.addEventListener("abort", abort, { once: true });
    pending.then(resolve, reject).then(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
  });
}

function openPinned(url: URL, address: Address, options: Options): Promise<IncomingMessage> {
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = transport.request(url, {
      method: options.method,
      signal: options.signal,
      headers: { ...options.headers, "Accept-Encoding": "identity" },
      agent: false,
      family: address.family,
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
    }, resolve);
    request.on("error", reject);
    request.end(options.body);
  });
}

export function createPublicFetch(resolve = dns.lookup, open = openPinned) {
  return async function publicFetch(target: string, options: Options): Promise<Response> {
    let url = new URL(target);
    for (let redirects = 0; ; redirects += 1) {
      options.signal.throwIfAborted();
      if (options.allowedHosts && (url.protocol !== "https:" || !options.allowedHosts.includes(url.hostname))) {
        throw new Error("Outbound host is outside the provider allowlist.");
      }
      const address = await withDeadline(resolvePublicAddress(url, resolve), options.signal);
      options.signal.throwIfAborted();
      const incoming = await open(url, address, options);
      const status = incoming.statusCode ?? 502;
      if ([301, 302, 303, 307, 308].includes(status)) {
        incoming.destroy();
        if (redirects >= 5 || options.allowRedirects === false || options.method === "POST" ||
            !incoming.headers.location || Object.keys(options.headers ?? {}).some((name) => /^(authorization|cookie)$/i.test(name))) {
          throw new Error("Outbound redirect rejected.");
        }
        const destination = new URL(incoming.headers.location, url);
        if (url.protocol === "https:" && destination.protocol !== "https:") throw new Error("Outbound HTTPS downgrade rejected.");
        url = destination;
        continue;
      }

      const encoding = (incoming.headers["content-encoding"] ?? "identity").trim().toLowerCase();
      if (!new Set(["identity", "gzip", "deflate", "br"]).has(encoding) || Number(incoming.headers["content-length"]) > options.maxBytes) {
        incoming.destroy();
        throw new Error("Unsupported encoding or outbound response exceeded the size limit.");
      }
      const chunks: Buffer[] = [];
      let size = 0;
      let wireSize = 0;
      async function* boundedWireBody() {
        for await (const chunk of incoming) {
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          wireSize += bytes.length;
          if (wireSize > options.maxBytes) {
            incoming.destroy();
            throw new Error("Outbound response exceeded the size limit.");
          }
          yield bytes;
        }
      }
      const wireStream = Readable.from(boundedWireBody());
      const bodyStream = encoding === "gzip" ? wireStream.pipe(createGunzip())
        : encoding === "deflate" ? wireStream.pipe(createInflate())
          : encoding === "br" ? wireStream.pipe(createBrotliDecompress()) : wireStream;
      for await (const chunk of bodyStream) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > options.maxBytes) {
          incoming.destroy();
          bodyStream.destroy();
          throw new Error("Outbound response exceeded the size limit.");
        }
        chunks.push(bytes);
      }
            const headers = new Headers();
      const contentType = incoming.headers["content-type"];
      if (typeof contentType === "string") headers.set("content-type", contentType);
      const body = size && ![204, 205, 304].includes(status) ? Buffer.concat(chunks) : null;
      const response = new Response(body, { status, headers });
      Object.defineProperty(response, "url", { value: url.href });
      return response;
    }
  };
}

export const publicFetch = createPublicFetch();
