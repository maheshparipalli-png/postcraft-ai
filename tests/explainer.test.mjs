import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createExplainerDiscoverySeed } from "./fixtures/explainer-discovery-seed.mjs";

test("Visual Explainer handoffs remove markup and navigation noise", async () => {
  const bundle = await build({
    entryPoints: ["lib/visual-explainer/handoff.ts"],
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
    alias: { "@": process.cwd() },
  });
  const { visualExplainerHandoff } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  const topic = visualExplainerHandoff(
    "LFM3 drafter speeds up phone inference",
    'Back to Articles a]:hidden"> <p>LiquidAI reports 4.5x faster decoding.</p> Upvote 19 Follow LiquidAI',
  );
  assert.equal(topic, "LFM3 drafter speeds up phone inference. LiquidAI reports 4.5x faster decoding.");
});

test("Visual Explainer renders readable, wrapped story text in every video format", async () => {
  const bundle = await build({
    entryPoints: ["app/visual-explainer/film.ts"],
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
  });
  const { paint } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  const narration =
    "Shared solar farms let apartment residents subscribe to clean electricity, receive credits on utility bills, and take part in the energy transition without owning a roof.";
  for (const [format, [width, height]] of Object.entries({
    "16:9": [1280, 720],
    "1:1": [900, 900],
    "9:16": [720, 1280],
  })) {
    const calls = [];
    const context = {
      font: "",
      measureText: (text) => ({
        width: text.length * (Number(/(\d+)px/.exec(context.font)?.[1]) || 16) * 0.53,
      }),
      fillText: (text, x, y) => calls.push({ text, x, y, font: context.font }),
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      arc() {},
      fill() {},
      save() {},
      restore() {},
    };
    const canvas = { getContext: () => context };
    const draw = await paint(
      canvas,
      [{ caption: "Community Solar Access", narration, description: "", frame: "", time: 0, split: false, origin: "" }],
      format,
    );
    draw(0, 0);
    assert.equal(canvas.width, width);
    assert.equal(canvas.height, height);
    const bodyLines = calls.filter((call) => call.font.endsWith("px sans-serif") && !call.font.startsWith("bold"));
    assert.ok(bodyLines.length >= 2, `${format} should wrap story text into multiple lines`);
    assert.ok(bodyLines.every((call) => call.y < height - 20), `${format} story text should stay inside the frame`);
    assert.ok(Number(/(\d+)px/.exec(bodyLines[0].font)?.[1]) >= 34, `${format} story text should use a readable font size`);
  }
});

test("image router retries OpenAI after the free provider is rate-limited", async () => {
  const bundle = await build({
    entryPoints: ["lib/ai/image.ts"],
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
    plugins: [{
      name: "image-config-fixture",
      setup(buildApi) {
        buildApi.onResolve({ filter: /^\.\/image-config$/ }, () => ({ namespace: "fixture", path: "image-config" }));
        buildApi.onResolve({ filter: /^\.\/errors$/ }, () => ({ namespace: "fixture", path: "errors" }));
        buildApi.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          contents: args.path === "image-config"
            ? "export const getRuntimeImageConfigs=async()=>globalThis.imageConfigs"
            : "export class AIProviderError extends Error { constructor(kind,message,options={}) { super(message); this.kind=kind; Object.assign(this, options); } }",
          loader: "js",
        }));
      },
    }],
  });
  const { generateAIImage } = await import(
    "data:text/javascript;base64," +
      Buffer.from(bundle.outputFiles[0].contents).toString("base64")
  );
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const calls = [];
  globalThis.imageConfigs = [
    { provider: "freellmapi", baseUrl: "https://free.example/v1", model: "@cf/flux", apiKey: "free-key", priority: 10 },
    { provider: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-image-2", apiKey: "paid-key", priority: 110 },
  ];
  console.warn = () => {};
  globalThis.fetch = async (url, options) => {
    calls.push({ url, authorization: options.headers.Authorization });
    if (url.startsWith("https://free.example")) {
      return Response.json({ error: "daily quota exhausted" }, { status: 429 });
    }
    return Response.json({ data: [{ b64_json: "AQID" }] });
  };
  try {
    const result = await generateAIImage("A clean editorial image");
    assert.equal(result.provider, "openai");
    assert.equal(result.model, "gpt-image-2");
    assert.equal(calls.length, 2);
    assert.equal(calls[0].authorization, "Bearer free-key");
    assert.equal(calls[1].authorization, "Bearer paid-key");
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    delete globalThis.imageConfigs;
  }
});

test("Visual Explainer seed has three fresh items per available discovery surface", () => {
  const seed = createExplainerDiscoverySeed();
  const groups = [seed.discover, seed.ideaRadarV2, seed.trends.google, seed.trends.mastodon];
  assert.ok(groups.every((items) => items.length === 3));
  assert.equal(seed.trends.youtube.length, 0);
  const ids = groups.flat().map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of groups.flat()) {
    assert.equal(new URL(item.url).hostname, "fixture.example.test");
    assert.ok(Date.now() - Date.parse(item.publishedAt) < 60 * 60_000);
    assert.ok(item.summary.split(/\s+/).length >= 15);
  }
});

test("route permissions, free-only gate, fallback and malformed output", async () => {
  process.env.EXPLAINER_FREE_TEXT = "first,second,third";
  const bundle = await build({
    entryPoints: ["app/api/visual-explainer/route.ts"],
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
    define: { "process.env.EXPLAINER_FREE_TEXT": '"first,second,third"' },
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
              "export const getBillingAccess=()=>globalThis.access,getRuntimeAIConfig=()=>globalThis.config,verifySourceUrl=async()=>({content:'',title:'',source:''})",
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
  const missingVision = await run(["data:image/jpeg;base64,AAAA"]);
  assert.equal(missingVision.status, 503);
  assert.equal((await missingVision.json()).code, "EXPLAINER_CONFIG_INCOMPLETE");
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
              narration: "This complete test story explains the evidence, the practical mechanism, and the reason that readers should care about what the source reports.",
            }),
          );
    return Response.json({ choices: [{ message: { content } }] });
  };
  const successfulDraft = await run();
  assert.equal(successfulDraft.status, 200, await successfulDraft.clone().text());
  assert.deepEqual(calls, ["first", "second", "third"]);
  config.provider = "openai";
  const unsupportedProvider = await run();
  assert.equal(unsupportedProvider.status, 503);
  assert.equal((await unsupportedProvider.json()).code, "EXPLAINER_CONFIG_INCOMPLETE");

  config.provider = "freellmapi";
  globalThis.fetch = async () => new Response(null, { status: 503 });
  const providerUnavailable = await run();
  assert.equal(providerUnavailable.status, 503);
  assert.equal((await providerUnavailable.json()).code, "EXPLAINER_MODEL_UNAVAILABLE");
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
