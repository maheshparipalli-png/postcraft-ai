import test from "node:test";
import assert from "node:assert/strict";
import { EditorialTransportError, withEditorialTransportRetry } from "./editorial-transport.ts";

test("temporary network interruption recovers with one retry", async () => {
  let attempts = 0, retried = 0;
  const result = await withEditorialTransportRetry(async () => {
    if (++attempts === 1) throw new EditorialTransportError();
    return "validated draft";
  }, new AbortController().signal, () => { retried++; }, 0);
  assert.equal(result, "validated draft");
  assert.equal(attempts, 2);
  assert.equal(retried, 1);
});

test("persistent disconnection gives a friendly error after at most two attempts", async () => {
  let attempts = 0;
  await assert.rejects(withEditorialTransportRetry(async () => { attempts++; throw new EditorialTransportError(); }, new AbortController().signal, () => {}, 0), /connection was interrupted/);
  assert.equal(attempts, 2);
});

test("editorial and authentication errors are not retried", async () => {
  const error = new Error("Source rejected for insufficient evidence");
  await assert.rejects(withEditorialTransportRetry(async () => { throw error; }, new AbortController().signal, () => assert.fail("retried rejected source"), 0), (caught) => caught === error);
});

test("cancellation during recovery prevents additional generation requests", async () => {
  const controller = new AbortController();
  let attempts = 0;
  await assert.rejects(withEditorialTransportRetry(async () => { attempts++; throw new EditorialTransportError(); }, controller.signal, () => controller.abort(), 0), { name: "AbortError" });
  assert.equal(attempts, 1);
});
