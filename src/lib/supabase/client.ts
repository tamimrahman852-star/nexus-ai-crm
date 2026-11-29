import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "@/lib/supabase/env";

let browserClient: SupabaseClient | null = null;

/** Browser Supabase client (singleton). Returns null when Supabase is not configured. */
export function getBrowserClient(): SupabaseClient | null {
  if (browserClient) return browserClient;
  const config = getSupabaseConfig();
  if (!config) return null;
  browserClient = createBrowserClient(config.url, config.key);
  return browserClient;
}
