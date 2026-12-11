import test from "node:test";
import assert from "node:assert/strict";
import { createOpenAICompatibleProvider } from "./openai-compatible.ts";

const create = (settings = {}) => createOpenAICompatibleProvider({ baseUrl: "https://example.test/v1", apiKey: "mock", model: "gpt-6-luna", providerLabel: "test", maxRetries: 0, ...settings });

test("native OpenAI uses the modern completion parameters without unsupported sampling", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.max_completion_tokens, 100);
    assert.equal(body.reasoning_effort, "none");
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.temperature, undefined);
    assert.deepEqual(body.response_format, { type: "json_object" });
    return Response.json({ choices: [{ message: { content: '{"status":"ok"}' } }] });
  });
  assert.equal(await create({ nativeOpenAI: true }).generateText("return JSON", { temperature: 0.2, format: "json", numPredict: 100 }), '{"status":"ok"}');
});

test("compatible gateway keeps its original parameter contract", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.max_tokens, 100);
    assert.equal(body.temperature, 0.2);
    assert.equal(body.max_completion_tokens, undefined);
    assert.equal(body.reasoning_effort, undefined);
    return Response.json({ choices: [{ message: { content: "draft" } }] });
  });
  assert.equal(await create().generateText("return draft", { temperature: 0.2, numPredict: 100 }), "draft");
});

test("interrupted response body is typed as an availability failure", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error("socket interrupted")); } })));
  await assert.rejects(create().generateText("prompt"), { kind: "network" });
});

test("FreeLLMAPI retries a routed upstream 404 and succeeds when the gateway selects a healthy route", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    if (calls === 1) return new Response("", { status: 404, headers: { "x-routed-via": "provider-a/model-a" } });
    return Response.json({ choices: [{ message: { content: "recovered" } }] });
  });
  assert.equal(await create({ providerLabel: "FreeLLMAPI", maxRetries: 1 }).generateText("prompt"), "recovered");
  assert.equal(calls, 2);
});

test("FreeLLMAPI reports a persistent routed 404 after bounded retries", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return new Response("", { status: 404 });
  });
  await assert.rejects(create({ providerLabel: "FreeLLMAPI", maxRetries: 2 }).generateText("prompt"), (error) => {
    assert.equal(error.kind, "gateway_unavailable");
    assert.equal(error.status, 404);
    assert.equal(error.retryable, true);
    return true;
  });
  assert.equal(calls, 3);
});

test("FreeLLMAPI retries structured generation without response_format when the gateway rejects it", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls += 1;
    const body = JSON.parse(init.body);
    if (calls === 1) {
      assert.deepEqual(body.response_format, { type: "json_object" });
      return Response.json({ error: { message: "unsupported response_format parameter" } }, { status: 400 });
    }
    assert.equal(body.response_format, undefined);
    return Response.json({ choices: [{ message: { content: '{"status":"CONNECTION_OK"}' } }] });
  });
  const result = await create({ providerLabel: "FreeLLMAPI", fallbackResponseFormat: true, maxRetries: 0 }).generateText("return JSON", { format: "json", numPredict: 100 });
  assert.equal(JSON.parse(result).status, "CONNECTION_OK");
  assert.equal(calls, 2);
});
