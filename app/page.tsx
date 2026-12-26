import HomeClient from "./home-client";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialUser: { id: string; email: string | null } | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) initialUser = { id: user.id, email: user.email ?? null };
  } catch {
    // Keep the public landing page available if auth configuration is unavailable.
  }
  return <HomeClient initialUser={initialUser} />;
}
