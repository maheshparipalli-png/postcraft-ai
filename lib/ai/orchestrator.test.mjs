import test from "node:test";
import assert from "node:assert/strict";
import { AIProviderError } from "./errors.ts";
import { buildAIUsageRow, instrumentAIProvider } from "./usage-instrumentation.ts";

test("instrumentAIProvider records ok latency for generateText and generateTextStream", async () => {
  const events = [];
  const base = {
    async generateText(prompt) {
      return `ok:${prompt}`;
    },
    async generateTextStream(prompt, _opts, onToken) {
      onToken("a");
      onToken("b");
      return `stream:${prompt}`;
    },
  };

  const wrapped = instrumentAIProvider(
    base,
    { userId: "user-1", projectId: "proj-1", feature: "studio_strategy", providerName: "freellmapi", model: "gpt-4o-mini" },
    (row) => { events.push(row); },
  );

  assert.equal(await wrapped.generateText("hello"), "ok:hello");
  const streamed = [];
  assert.equal(await wrapped.generateTextStream("world", undefined, (t) => streamed.push(t)), "stream:world");
  assert.deepEqual(streamed, ["a", "b"]);
  assert.equal(events.length, 2);
  assert.equal(events[0].status, "ok");
  assert.equal(events[0].feature, "studio_strategy");
  assert.equal(events[0].provider, "freellmapi");
  assert.equal(events[1].status, "ok");
  assert.ok(events[0].latency_ms >= 0);
});

test("instrumentAIProvider records AIProviderError kind without masking thrown errors", async () => {
  const events = [];
  const failing = {
    async generateText() {
      throw new AIProviderError("rate_limited", "Busy", { provider: "FreeLLMAPI" });
    },
    async generateTextStream() {
      throw new Error("boom");
    },
  };

  const wrapped = instrumentAIProvider(
    failing,
    { feature: "discover", providerName: "freellmapi", model: "qwen" },
    (row) => { events.push(row); },
  );

  await assert.rejects(() => wrapped.generateText("hi"), (err) => err instanceof AIProviderError && err.kind === "rate_limited");
  await assert.rejects(() => wrapped.generateTextStream("hi", undefined, () => {}), /boom/);
  assert.equal(events[0].status, "error");
  assert.equal(events[0].error_kind, "rate_limited");
  assert.equal(events[1].error_kind, "unexpected_error");
});

test("instrumentAIProvider ignores telemetry recorder failures and buildAIUsageRow clamps fields", async () => {
  const wrapped = instrumentAIProvider(
    { async generateText() { return "safe"; }, async generateTextStream() { return "safe"; } },
    { feature: "x".repeat(120), providerName: "", model: "m", modality: "text" },
    () => { throw new Error("db down"); },
  );

  assert.equal(await wrapped.generateText("ping"), "safe");
  const row = buildAIUsageRow({
    feature: " ".repeat(4),
    provider: "freellmapi",
    model: "model-x",
    status: "ok",
    latencyMs: -25,
  });
  assert.equal(row.feature, "unknown");
  assert.equal(row.latency_ms, 0);
  assert.equal(row.user_id, null);
});
