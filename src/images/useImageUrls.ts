import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { useRelayApi } from "@/relay/RelayApiContext";

export type ImageUrls = ReadonlyMap<string, { original: string; thumb: string }>;

// 中継役の POST /images/sign は1回に200件まで
const CHUNK = 200;
// 署名URLの期限の5分前に頼み直す
const MARGIN_MS = 5 * 60_000;
const MIN_REFRESH_MS = 30_000;
const EMPTY: ImageUrls = new Map();

type Signed = { urls: ImageUrls; refreshAt: number };

const untilRefresh = (data: Signed | undefined) =>
  data ? Math.max(data.refreshAt - Date.now(), 0) : 0;

/**
 * 画像のキーから表示用の署名URLを得る。空・重複を除き、並べ替えてから200件ずつ頼む。
 * 中継役がない・頼むのに失敗したときは空（画面は代わりの表示を出す）
 */
export function useImageUrls(imageKeys: readonly (string | null | undefined)[]): ImageUrls {
  const relay = useRelayApi();
  const { session } = useAuth();
  const userId = session?.user.id;
  const joined = [...new Set(imageKeys.filter((k): k is string => Boolean(k)))].sort().join(",");
  const keys = useMemo(() => (joined === "" ? [] : joined.split(",")), [joined]);

  const query = useQuery({
    queryKey: ["signed-images", userId, joined],
    enabled: Boolean(relay && userId && keys.length > 0),
    queryFn: async (): Promise<Signed> => {
      const chunks: string[][] = [];
      for (let i = 0; i < keys.length; i += CHUNK) chunks.push(keys.slice(i, i + CHUNK));
      const results = await Promise.all(chunks.map((chunk) => relay!.signImages(chunk)));
      const expiresAt = Math.min(...results.map((r) => Date.parse(r.expiresAt)));
      return {
        urls: new Map(results.flatMap((r) => Object.entries(r.urls))),
        refreshAt: expiresAt - MARGIN_MS,
      };
    },
    staleTime: (q) => untilRefresh(q.state.data),
    // 画面がしばらく裏にあると定期の取り直しが止まるので、戻ったときに期限が近ければ取り直す
    refetchOnWindowFocus: true,
    // 登録してキーが増えたときも、新しい URL が届くまで今の画像を出し続ける
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data ? Math.max(untilRefresh(q.state.data), MIN_REFRESH_MS) : false,
  });
  return query.data?.urls ?? EMPTY;
}
