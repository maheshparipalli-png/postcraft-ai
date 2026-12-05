import { isSavedDraft, type ComposerDraft } from "./composer.ts";

const key = (userId: string) => "postcraft-v2-drafts:" + userId;
export function readDrafts(userId: string): ComposerDraft[] {
  try {
    const rows: unknown = JSON.parse(window.localStorage.getItem(key(userId)) || "[]");
    return Array.isArray(rows) ? rows.filter(isSavedDraft).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
  } catch { return []; }
}
export function storeDraft(userId: string, draft: ComposerDraft) {
  const updated = { ...draft, updatedAt: new Date().toISOString() };
  const rows = readDrafts(userId).filter(item => item.id !== draft.id);
  window.localStorage.setItem(key(userId), JSON.stringify([updated, ...rows]));
  return updated;
}

export function removeDraft(userId: string, id: string) {
  const rows = readDrafts(userId).filter(draft => draft.id !== id);
  window.localStorage.setItem(key(userId), JSON.stringify(rows));
}