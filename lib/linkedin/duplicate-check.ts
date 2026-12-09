import { createHash } from "node:crypto";
import type { createClient } from "@/lib/supabase/server";
import { isNearDuplicatePublication, publicationSourceIdentity } from "@/lib/postcard/publication-quality";
import { activePublicationStatuses } from "./publication-state";

export function normalizedPublicationUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(?:utm_|gclid$|fbclid$|mc_cid$|mc_eid$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url.toString().replace(/\/$/, "");
  } catch { return value.trim().replace(/\/$/, ""); }
}

// Preserve the existing reservation hash format for historical matches and the
// unique reservation index. A second pass catches formatting-level variants.
export function publicationHash(commentary: string) {
  return createHash("sha256").update(commentary.toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");
}

export async function findPublicationDuplicate(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, commentary: string, normalizedSourceUrl: string | null) {
  const query = () => supabase.from("postcraft_publications").select("publish_status").eq("user_id", userId).in("publish_status", activePublicationStatuses);
  const { data: byHash, error: hashError } = await query().eq("content_hash", publicationHash(commentary)).limit(1);
  if (hashError) throw hashError;
  if (byHash?.length) return byHash[0];
  if (normalizedSourceUrl) {
    const { data: bySource, error: sourceError } = await query().eq("source_url", normalizedSourceUrl).limit(1);
    if (sourceError) throw sourceError;
    if (bySource?.length) return bySource[0];
  }
  // Look for near-identical recent commentary and equivalent URLs with older
  // tracking parameters, while keeping the history query scoped and bounded.
  const { data: recent, error: historyError } = await supabase.from("postcraft_publications")
    .select("publish_status,post_text,source_url").eq("user_id", userId).in("publish_status", activePublicationStatuses)
    .order("created_at", { ascending: false }).limit(200);
  if (historyError) throw historyError;
  const sourceIdentity = publicationSourceIdentity(normalizedSourceUrl);
  return (recent || []).find(row => (sourceIdentity && publicationSourceIdentity(row.source_url) === sourceIdentity) ||
    (typeof row.post_text === "string" && isNearDuplicatePublication(commentary, row.post_text))) || null;
}
