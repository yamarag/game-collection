import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readPublicEnv } from "./env";

export function createSupabaseClient(): SupabaseClient {
  const { supabaseUrl, supabasePublishableKey } = readPublicEnv(import.meta.env);
  return createClient(supabaseUrl, supabasePublishableKey);
}
