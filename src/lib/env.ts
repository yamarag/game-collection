export function readPublicEnv(env: Record<string, string | undefined>): {
  supabaseUrl: string;
  supabasePublishableKey: string;
} {
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      "VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を .env.local に設定してください",
    );
  }
  return { supabaseUrl, supabasePublishableKey };
}
