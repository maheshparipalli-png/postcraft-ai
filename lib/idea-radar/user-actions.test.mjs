import test from "node:test";
import assert from "node:assert/strict";
import { indexIdeaActions, savedIdeaIdBatches, shouldShowIdeaInRadar } from "./user-actions.ts";

test("saved ideas are selected by account action even when absent from the newest feed", () => {
  const index = indexIdeaActions([{ idea_id: "old-saved", action: "saved" }, { idea_id: "hidden-saved", action: "saved" }, { idea_id: "hidden-saved", action: "hidden" }, { idea_id: "used-only", action: "used" }, { idea_id: "saved-used", action: "saved" }, { idea_id: "saved-used", action: "used" }]);
  assert.deepEqual(savedIdeaIdBatches(index), [["old-saved", "saved-used"]]);
  assert.deepEqual(index["saved-used"], ["saved", "used"]);
});

test("large saved collections are requested in bounded batches without duplicates", () => {
  const actions = Array.from({ length: 125 }, (_, i) => ({ idea_id: `id-${i}`, action: "saved" }));
  const index = indexIdeaActions([...actions, actions[0]]);
  const batches = savedIdeaIdBatches(index);
  assert.deepEqual(batches.map(batch => batch.length), [50, 50, 25]);
  assert.equal(new Set(batches.flat()).size, 125);
  assert.deepEqual(savedIdeaIdBatches(indexIdeaActions([])), []);
});

test("confirmed-used stories disappear from Current while remaining in Saved", () => {
  assert.equal(shouldShowIdeaInRadar([], false), true);
  assert.equal(shouldShowIdeaInRadar(["used"], false), false);
  assert.equal(shouldShowIdeaInRadar(["saved", "used"], false), false);
  assert.equal(shouldShowIdeaInRadar(["saved", "used"], true), true);
  assert.equal(shouldShowIdeaInRadar(["hidden", "saved"], true), false);
  assert.equal(shouldShowIdeaInRadar(["saved"], true), true);
});
