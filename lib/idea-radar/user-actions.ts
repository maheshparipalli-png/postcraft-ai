/** Index actions belonging to the authenticated user. Hidden ideas stay hidden
 * even when they were saved previously. */
export function indexIdeaActions(actions: readonly { idea_id: string; action: string }[]): Record<string, string[]> {
  const index: Record<string, string[]> = Object.create(null);
  for (const action of actions) {
    const list = index[action.idea_id] ??= [];
    if (!list.includes(action.action)) list.push(action.action);
  }
  return index;
}

/** Small IN lists avoid oversized database request URLs. Saved ideas are queried
 * by these IDs rather than being searched for inside the newest global feed. */
export function savedIdeaIdBatches(index: Record<string, string[]>): string[][] {
  const ids = Object.keys(index).filter(id => index[id].includes("saved") && !index[id].includes("hidden"));
  const batches: string[][] = [];
  for (let offset = 0; offset < ids.length; offset += 50) batches.push(ids.slice(offset, offset + 50));
  return batches;
}

/** Hidden items never appear; used items disappear from Current but remain in Saved. */
export function shouldShowIdeaInRadar(actions: readonly string[], savedOnly = false): boolean {
  if (actions.includes("hidden")) return false;
  if (savedOnly) return actions.includes("saved");
  return !actions.includes("used");
}
