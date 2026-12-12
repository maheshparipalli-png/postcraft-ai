import type { createAdminClient } from "@/lib/supabase/admin";
import { validUserId } from "./account-lifecycle.ts";

/** Only the server-managed, user-ID-prefixed generated-image bucket; no
 * cross-user URLs or client paths are accepted. Other owned storage blocks Auth
 * deletion and requires review rather than a broad storage deletion. */
export async function removeAccountGeneratedImages(admin: ReturnType<typeof createAdminClient>, userId: string) {
  if (!validUserId(userId)) throw new Error("Invalid storage owner");
  const bucket = admin.storage.from("postcraft-images");
  const files: string[] = [];
  const queue = [userId];
  let visited = 0;
  while (queue.length) {
    const path = queue.shift()!;
    for (let offset = 0;; offset += 100) {
      const { data, error } = await bucket.list(path, { limit: 100, offset, sortBy: {column:"name",order:"asc"} });
      if (error) throw new Error("Generated image inventory unavailable");
      const rows = data ?? [];
      for (const row of rows) {
        if (++visited > 10000) throw new Error("Generated image inventory requires review");
        if (!row.name || row.name.includes("/") || row.name === "." || row.name === "..") throw new Error("Unexpected generated image path");
        const child = path + "/" + row.name;
        if (row.id) files.push(child); else queue.push(child);
      }
      if (rows.length < 100) break;
    }
  }
  for (let i = 0; i < files.length; i += 100) {
    const { error } = await bucket.remove(files.slice(i,i+100));
    if (error) throw new Error("Generated image removal incomplete");
  }
  return files.length;
}
