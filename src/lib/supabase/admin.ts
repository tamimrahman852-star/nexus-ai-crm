import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "@/lib/supabase/env";

/**
 * A server-only client that bypasses Row Level Security. It exists for the few requests that arrive
 * without a signed-in user: tracking pixels, email-provider webhooks, and public lead forms.
 * Every caller must validate its input before using it, and must never pass this client to the browser.
 */
export function createAdminClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !serviceKey) return null;
  return createClient(config.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function isAdminConfigured(): boolean {
  return Boolean(getSupabaseConfig() && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
