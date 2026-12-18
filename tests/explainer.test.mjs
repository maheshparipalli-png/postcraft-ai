import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
test("route permissions, free-only gate, fallback and malformed output", async () => {
  const bundle = await build({
    entryPoints: ["app/api/visual-explainer/route.ts"],
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
    plugins: [
      {
        name: "fixtures",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\// }, (args) => ({
            namespace: "fake",
            path: args.path,
          }));
          b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({
            contents:
              "export const getBillingAccess=()=>globalThis.access,getRuntimeAIConfig=()=>globalThis.config",
          }));
        },
      },
    ],
  });
  const { POST } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  const run = (frames = []) =>
    POST(
      Request.json
        ? Request.json({ topic: "test", frames })
        : new Request("https://local.test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ topic: "test", frames }),
          }),
    );
  globalThis.access = {};
  assert.equal((await run()).status, 401);
  globalThis.access = { user: {} };
  assert.equal((await run()).status, 403);
  access.allowed = true;
  globalThis.config = {
    provider: "freellmapi",
    baseUrl: "https://gateway.invalid/v1",
  };
  delete process.env.EXPLAINER_FREE_VISION;
  assert.equal((await run(["data:image/jpeg;base64,AAAA"])).status, 503);
  assert.equal((await run(["https://example.com"])).status, 400);
  process.env.EXPLAINER_FREE_TEXT = "first,second,third";
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const { model } = JSON.parse(options.body);
    calls.push(model);
    if (model === "first") return new Response(null, { status: 429 });
    const content =
      model === "second"
        ? "[]"
        : JSON.stringify(
            Array(3).fill({
              caption: "sample",
              description: "test",
              narration: "review",
            }),
          );
    return Response.json({ choices: [{ message: { content } }] });
  };
  assert.equal((await run()).status, 200);
  assert.deepEqual(calls, ["first", "second", "third"]);
  config.provider = "openai";
  assert.equal((await run()).status, 503);
});
test("private project, scene uploads, render, cancellation and confirmed publication", async () => {
  const bundle = await build({
    entryPoints: ["app/visual-explainer/cloud.ts"],
    platform: "node",
    format: "esm",
    bundle: true,
    write: false,
    plugins: [
      {
        name: "local",
        setup(b) {
          b.onResolve({ filter: /supabase\/client|^\.\/film$/ }, (a) => ({
            path: a.path,
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents:
              'export const createClient=()=>globalThis.client, render=async()=>new Blob(["sample"])',
          }));
        },
      },
    ],
  });
  const { narrate, linkedin } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  let accepted = true;
  globalThis.confirm = () => accepted;
  const uploads = [],
    requests = [];
  globalThis.client = {
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    storage: {
      from: (bucket) => ({
        upload: async (path) => {
          uploads.push([bucket, path]);
          return {};
        },
      }),
    },
  };
  globalThis.fetch = async (path, opts) => {
    if (path === "private") return new Response("0000ftyp" + "0".repeat(1100));
    const body = JSON.parse(opts.body);
    requests.push([path, body, opts.method]);
    return Response.json({
      project: { id: "p" },
      asset: { id: "asset" + requests.length, signedUrl: "private" },
      publicationId: "draft",
      status: "published",
    });
  };
  const project = {
    rights: "I own this footage",
    topic: "test",
    format: "16:9",
    scenes: Array(3).fill({ narration: "Short script", caption: "sample" }),
  };
  await assert.rejects(
    narrate(project, "other", {}, "", "", () => {}),
    /Sign in/,
  );
  assert.equal(requests.length, 0);
  const result = await narrate(project, "owner", {}, "", "", () => {});
  assert.equal(uploads.length, 3);
  assert.ok(
    uploads.every(
      ([b, p]) => b === "postcraft-videos" && p.startsWith("owner/p/uploads/"),
    ),
  );
  assert.equal(requests[4][2], "PUT");
  assert.deepEqual(
    requests[4][1].scenes.map((s) => s.assetId),
    ["asset2", "asset3", "asset4"],
  );
  assert.equal(requests[5][0], "/api/video/render");
  accepted = false;
  await linkedin(result.remote, "test");
  assert.equal(requests.length, 6);
  accepted = true;
  const draft = await linkedin(result.remote, "test");
  assert.deepEqual(requests[6].slice(0, 2), [
    "/api/video/linkedin-upload",
    { projectId: "p", assetId: "asset6", caption: "test" },
  ]);
  accepted = false;
  await linkedin(draft, "test");
  assert.equal(requests.length, 7);
  accepted = true;
  const published = await linkedin(draft, "test");
  assert.deepEqual(requests[7].slice(0, 2), [
    "/api/video/linkedin-publish",
    { publicationId: "draft", confirm: true },
  ]);
  await linkedin(published, "test");
  assert.equal(requests.length, 8);
});
