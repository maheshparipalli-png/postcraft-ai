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
