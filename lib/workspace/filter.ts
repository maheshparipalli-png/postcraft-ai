export type WorkspaceFilter = "all" | "draft" | "published";

export function filterWorkspacePosts<T extends { status: string | null; title: string | null; content: string; topic: string | null; angle: string | null; tone: string | null }>(posts: T[], filter: WorkspaceFilter, search: string): T[] {
  const query = search.trim().toLowerCase();
  return posts.filter(post => {
    const status = post.status || "draft";
    const searchable = [post.title, post.content, post.topic, post.angle, post.tone].filter(Boolean).join(" ").toLowerCase();
    return (filter === "all" || status === filter) && (!query || searchable.includes(query));
  });
}

export function filterWorkspaceAccountDrafts<T extends { title: string; origin: string; status: string }>(drafts: T[], filter: WorkspaceFilter, search: string): T[] {
  if (filter === "published") return [];
  const query = search.trim().toLowerCase();
  return drafts.filter(draft => draft.status === "draft" && (!query || `${draft.title} ${draft.origin}`.toLowerCase().includes(query)));
}

export function workspaceView(input: { filter: WorkspaceFilter; search: string; postsLoading: boolean; accountDraftsLoading: boolean; postsError: boolean; accountDraftsError: boolean; matchingPosts: number; matchingAccountDrafts: number; totalPosts: number; totalAccountDrafts: number }) {
  const relevantDrafts = input.filter !== "published";
  if (input.postsLoading) return "loading";
  if (input.matchingPosts > 0) return "results";
  if (relevantDrafts && (input.matchingAccountDrafts > 0 || input.accountDraftsLoading)) return "account-drafts";
  if (input.postsError || (relevantDrafts && input.accountDraftsError)) return "unavailable";
  if (input.search.trim() || input.filter !== "all" || input.totalPosts > 0 || input.totalAccountDrafts > 0) return "no-matches";
  return "empty";
}
