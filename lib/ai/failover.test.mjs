import test from "node:test";
import assert from "node:assert/strict";
import { AIProviderError } from "./errors.ts";
import { canFailOver, createFailoverAIProvider } from "./failover.ts";
import { getAIBackupStatus, getConfiguredBackupProvider } from "./failover-config.ts";

const failure = (kind, status) => new AIProviderError(kind, "mock outage", { provider: "test", status });
function mockProvider(generateText, generateTextStream = async (prompt, options, emit) => {
  const content = await generateText(prompt, options);
  emit(content);
  return content;
}) { return { generateText, generateTextStream }; }
const create = (primary, backup) => createFailoverAIProvider({ primary, backup, primaryName: "mock primary", backupName: "mock backup" });

test("successful primary request never calls the backup", async () => {
  const provider = create(mockProvider(async () => "primary success"), mockProvider(async () => assert.fail("backup called")));
  assert.equal(await provider.generateText("prompt"), "primary success");
});

test("availability failures use backup; preserve prompt, structured format, and bounded token/time budget", async () => {
  for (const [kind, status] of [["gateway_unavailable", 502], ["tunnel_unavailable", 530], ["network"], ["timeout"], ["rate_limited", 429], ["malformed_response"], ["provider_error", 500]]) {
    const provider = create(mockProvider(async (_, options) => {
      assert.ok(options.timeoutMs < 30_000);
      throw failure(kind, status);
    }), mockProvider(async (prompt, options) => {
      assert.equal(prompt, "source context");
      assert.equal(options.format, "json");
      assert.equal(options.numPredict, 4000);
      assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 30_000);
      return '{"status":"ok"}';
    }));
    assert.equal(await provider.generateText("source context", { timeoutMs: 30_000, format: "json", numPredict: 9000 }), '{"status":"ok"}');
  }
});

test("authentication, bad request and editorial rejection do not fail over", async () => {
  for (const kind of ["invalid_api_key", "invalid_config", "missing_api_key", "bad_request", "content_invalid", "not_configured", "provider_error"]) {
    const error = failure(kind, 400);
    assert.equal(canFailOver(error), false);
    const provider = create(mockProvider(async () => { throw error; }), mockProvider(async () => assert.fail("backup called")));
    await assert.rejects(provider.generateText("prompt"), (caught) => caught === error);
  }
  assert.equal(canFailOver(new Error("unknown bug")), false);
});

test("stream failure before tokens can fail over", async () => {
  const tokens = [];
  const provider = create(mockProvider(async () => { throw failure("network"); }), mockProvider(async () => "backup draft"));
  assert.equal(await provider.generateTextStream("prompt", {}, (token) => tokens.push(token)), "backup draft");
  assert.deepEqual(tokens, ["backup draft"]);
});

test("stream failure after tokens never appends a separate backup response", async () => {
  const tokens = [];
  const provider = create(mockProvider(async () => "unused", async (_, __, emit) => {
    emit("partial"); throw failure("network");
  }), mockProvider(async () => assert.fail("backup called")));
  await assert.rejects(provider.generateTextStream("prompt", {}, (token) => tokens.push(token)), { kind: "network" });
  assert.deepEqual(tokens, ["partial"]);
});

test("dual failure gives a safe unavailable error", async () => {
  const provider = create(mockProvider(async () => { throw failure("gateway_unavailable"); }), mockProvider(async () => { throw new Error("private upstream detail"); }));
  await assert.rejects(provider.generateText("prompt"), (error) => error.kind === "gateway_unavailable" && !error.message.includes("private upstream detail"));
});

test("backup requires explicit opt-in, a model, a connection, and a different provider", (t) => {
  const names = ["AI_FALLBACK_PROVIDER", "AI_FALLBACK_MODEL", "OPENAI_API_KEY"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  t.after(() => { for (const name of names) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; } });
  for (const name of names) delete process.env[name];
  process.env.OPENAI_API_KEY = "mock-not-a-real-key";
  process.env.AI_FALLBACK_MODEL = "mock-model";
  assert.equal(getAIBackupStatus("freellmapi").enabled, false);
  assert.equal(getConfiguredBackupProvider("freellmapi"), null);
  process.env.AI_FALLBACK_PROVIDER = "openai";
  assert.equal(getAIBackupStatus("freellmapi").configured, true);
  assert.equal(getConfiguredBackupProvider("freellmapi").name, "OpenAI");
  assert.equal(getAIBackupStatus("openai").configured, false);
  assert.equal(JSON.stringify(getAIBackupStatus("freellmapi")).includes(process.env.OPENAI_API_KEY), false);
  delete process.env.OPENAI_API_KEY;
  assert.equal(getAIBackupStatus("freellmapi").configured, false);
});
