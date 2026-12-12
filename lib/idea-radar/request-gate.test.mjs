import test from "node:test";
import assert from "node:assert/strict";
import { createRequestGate } from "./request-gate.ts";

test("a slow earlier category request cannot replace a newer Saved result", async () => {
  const gate = createRequestGate();
  let displayed = "";
  const old = Promise.withResolvers();
  const first = gate.start();
  const completion = old.promise.then(result => { if (gate.isCurrent(first)) displayed = result; });
  const latest = gate.start();
  if (gate.isCurrent(latest)) displayed = "Saved";
  old.resolve("Old category");
  await completion;
  assert.equal(displayed, "Saved");
});

test("filter cleanup invalidates pending results and their loading state", () => {
  const gate = createRequestGate();
  const id = gate.start();
  assert.equal(gate.isCurrent(id), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(id), false);
  assert.equal(gate.isCurrent(gate.start()), true);
});
