// Workers 専用の型を使わない（結合テストから Node でも読み込む）
export interface AuthUser {
  id: string;
}

// Supabase の GET /auth/v1/user でトークンを確かめる。ログアウト済みのセッションも 403 で拒否される。
// 401・403 は null（ログインしていない）。それ以外の失敗は、ログインしていない扱いにせず例外にする。
export async function verifyUser(
  token: string,
  opts: { supabaseUrl: string; publishableKey: string; fetch: typeof fetch },
): Promise<AuthUser | null> {
  const res = await opts.fetch(`${opts.supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`, {
    headers: { apikey: opts.publishableKey, authorization: `Bearer ${token}` },
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`ログインの確認に失敗しました（${res.status}）`);
  const body = (await res.json()) as { id?: unknown };
  return typeof body.id === "string" && body.id.length > 0 ? { id: body.id } : null;
}
