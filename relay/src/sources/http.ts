import { SourceError } from "./types";

const TIMEOUT_MS = 8000;

// 取得元への要求。通信の失敗・タイムアウトは error、429 は rate_limited にする。
// メッセージには URL（キーを含む）を入れない。
export async function sourceRequest(
  fetch: typeof globalThis.fetch,
  label: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SourceError("error", `${label}に接続できませんでした`);
  }
  if (res.status === 429) throw new SourceError("rate_limited", `${label}の回数制限に達しました`);
  return res;
}

export async function readJson<T>(res: Response, label: string): Promise<T> {
  if (!res.ok) throw new SourceError("error", `${label}がエラーを返しました（${res.status}）`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new SourceError("error", `${label}の応答を読めませんでした`);
  }
}

export function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}
