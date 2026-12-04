export function readPublicEnv(env: Record<string, string | undefined>): {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** 中継役の URL（秘密ではない）。ないときは取得元での検索と画像が使えない */
  relayUrl: string | null;
} {
  const supabaseUrl = env.VITE_SUPABASE_URL;
  const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      "VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を .env.local に設定してください",
    );
  }
  const relayUrl = env.VITE_RELAY_URL?.trim().replace(/\/+$/, "") || null;
  return { supabaseUrl, supabasePublishableKey, relayUrl };
}
