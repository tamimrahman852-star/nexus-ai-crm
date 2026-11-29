export interface SupabaseConfig {
  url: string;
  key: string;
}

/**
 * Reads the public Supabase settings. Both the legacy anon key and the newer publishable key work.
 * NEXT_PUBLIC_* variables must be referenced statically so Next.js can inline them into the browser bundle.
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}
