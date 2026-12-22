import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingAccess } from "@/lib/billing/access";

export async function GET(request: Request) {
  const access = await getBillingAccess();
  if (!access.allowed || !access.user) {
    return new Response("Sign in with an active PostCraft subscription.", {
      status: access.authenticated ? 402 : 401,
    });
  }

  const path = new URL(request.url).searchParams.get("path") || "";
  const prefix = `${access.user.id}/`;
  const ownedPath = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  if (!/^\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.png$/i.test(ownedPath)) {
    return new Response("Invalid image path.", { status: 400 });
  }

  const { data, error } = await createAdminClient()
    .storage.from("postcraft-images")
    .download(path);
  if (error || !data) return new Response("Image not found.", { status: 404 });

  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
