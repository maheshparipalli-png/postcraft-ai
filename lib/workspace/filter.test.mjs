import test from "node:test";
import assert from "node:assert/strict";
import { filterWorkspacePosts, filterWorkspaceAccountDrafts, workspaceView } from "./filter.ts";

const post = { id: "one", status: null, title: "Decision journal", content: "Review a difficult choice", topic: "Leadership", angle: null, tone: "Analytical" };
const published = { ...post, id: "two", status: "published", title: "Product strategy", content: "Launch review" };
const drafts = [{ id: "card", status: "draft", title: "Quarterly priorities", origin: "carousel" }, { id: "done", status: "published", title: "Quarterly priorities", origin: "carousel" }];
const input = { filter: "all", search: "", postsLoading: false, accountDraftsLoading: false, postsError: false, accountDraftsError: false, matchingPosts: 0, matchingAccountDrafts: 0, totalPosts: 0, totalAccountDrafts: 0 };

test("draft and published filters preserve existing status semantics and match search case-insensitively", () => {
  assert.deepEqual(filterWorkspacePosts([post, published], "draft", " REVIEW ").map(item => item.id), ["one"]);
  assert.deepEqual(filterWorkspacePosts([post, published], "published", "product").map(item => item.id), ["two"]);
  assert.deepEqual(filterWorkspacePosts([post, published], "all", "unmatched"), []);
  assert.equal(filterWorkspacePosts([post, published], "all", "analytical").length, 2);
});

test("account draft search excludes published cards and respects the Published filter", () => {
  assert.deepEqual(filterWorkspaceAccountDrafts(drafts, "draft", " QUARTERLY ").map(item => item.id), ["card"]);
  assert.deepEqual(filterWorkspaceAccountDrafts(drafts, "all", "carousel").map(item => item.id), ["card"]);
  assert.deepEqual(filterWorkspaceAccountDrafts(drafts, "published", ""), []);
});

test("Published empty state does not depend on irrelevant account draft loading or errors", () => {
  assert.equal(workspaceView({ ...input, filter: "published", accountDraftsLoading: true }), "no-matches");
  assert.equal(workspaceView({ ...input, filter: "published", accountDraftsError: true }), "no-matches");
});

test("workspace distinguishes empty, filtered, loading and unavailable views", () => {
  assert.equal(workspaceView(input), "empty");
  assert.equal(workspaceView({ ...input, search: "missing", totalAccountDrafts: 4 }), "no-matches");
  assert.equal(workspaceView({ ...input, accountDraftsLoading: true }), "account-drafts");
  assert.equal(workspaceView({ ...input, matchingAccountDrafts: 1 }), "account-drafts");
  assert.equal(workspaceView({ ...input, postsError: true }), "unavailable");
  assert.equal(workspaceView({ ...input, accountDraftsError: true }), "unavailable");
  assert.equal(workspaceView({ ...input, matchingPosts: 1, accountDraftsError: true }), "results");
});
