import type { AuthChangeEvent, Session, SupabaseClient } from "@supabase/supabase-js";

type AuthListener = (event: AuthChangeEvent, session: Session | null) => void;

export function fakeSession(): Session {
  return { access_token: "token", user: { id: "user-1" } } as unknown as Session;
}

// 認証まわりの一部だけを実装した偽クライアント。必要な mock はここに足していく。
export function createFakeClient(
  session: Session | null = null,
  options: { getSession?: () => Promise<{ data: { session: Session | null }; error: unknown }> } = {},
) {
  const listeners = new Set<AuthListener>();
  const unsubscribe = vi.fn();
  const auth = {
    getSession: vi.fn(options.getSession ?? (async () => ({ data: { session }, error: null }))),
    onAuthStateChange: vi.fn((listener: AuthListener) => {
      listeners.add(listener);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners.delete(listener);
              unsubscribe();
            },
          },
        },
      };
    }),
  };
  const client = { auth } as unknown as SupabaseClient;
  const emit = (event: AuthChangeEvent, next: Session | null) => listeners.forEach((l) => l(event, next));
  return { client, auth, emit, unsubscribe };
}
