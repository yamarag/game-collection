import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";

type AuthValue = { session: Session | null; loading: boolean; client: SupabaseClient };

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({
  client,
  children,
}: {
  client: SupabaseClient;
  children: ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let eventSeen = false;
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      eventSeen = true;
      setSession(next);
    });
    client.auth
      .getSession()
      .then(({ data: { session: initial }, error }) => {
        if (!active) return;
        if (!eventSeen && !error) setSession(initial);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const value = useMemo(() => ({ session, loading, client }), [session, loading, client]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く
export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth は AuthProvider の中で使ってください");
  return value;
}
