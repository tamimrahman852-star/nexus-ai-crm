import { cookies } from "next/headers";

import { GUEST_COOKIE } from "@/lib/auth/constants";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AppSession =
  | { mode: "user"; id: string; email: string; name: string }
  | { mode: "guest"; name: string };

/** Resolves who is using the app: a signed-in user, a guest visitor, or nobody. */
export async function getSession(): Promise<AppSession | null> {
  if (getSupabaseConfig()) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (user) {
        const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
        const email = user.email ?? "";
        return { mode: "user", id: user.id, email, name: metadataName || email.split("@")[0] || "there" };
      }
    } catch {
      // Treat an unreachable auth service as signed out.
    }
  }

  const cookieStore = await cookies();
  if (cookieStore.get(GUEST_COOKIE)?.value === "1") return { mode: "guest", name: "Guest visitor" };
  return null;
}
