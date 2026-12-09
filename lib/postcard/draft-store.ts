import { isSavedDraft, type ComposerDraft } from "./composer.ts";
import { publicationSourceIdentity } from "./publication-quality.ts";

const key = (userId: string) => "postcraft-v2-drafts:" + userId;
export function readDrafts(userId: string): ComposerDraft[] {
  try {
    const rows: unknown = JSON.parse(window.localStorage.getItem(key(userId)) || "[]");
    return Array.isArray(rows) ? rows.filter(isSavedDraft).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
  } catch { return []; }
}

/** Reuse identical re-imports without replacing any existing edits or removing
 * old drafts. Different angles, edited source material and formats remain separate. */
export function findEquivalentDraft(rows: ComposerDraft[], incoming: ComposerDraft) {
  const sourceKey = (draft: ComposerDraft) => JSON.stringify(draft.sources.map(source => [publicationSourceIdentity(source.url) || "", source.title, source.summary]));
  const sources = sourceKey(incoming);
  return rows.find(row => row.origin === incoming.origin && row.title === incoming.title && row.angle === incoming.angle && row.ideaId === incoming.ideaId &&
    (row.workspacePostId || "") === (incoming.workspacePostId || "") && row.carousel?.format === incoming.carousel?.format && row.carousel?.template === incoming.carousel?.template && sourceKey(row) === sources &&
    (incoming.commentary.trim() ? (incoming.commentary === row.commentary || incoming.commentary === row.originalCommentary) : Boolean(incoming.ideaId)));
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
