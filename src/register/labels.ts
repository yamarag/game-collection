import type { AttemptStatus, SourceId } from "../../relay/src/api-types";

export const SOURCE_LABELS: Record<SourceId, string> = {
  rakuten: "楽天",
  yahoo: "Yahoo!",
  igdb: "IGDB",
};

export const SOURCES: SourceId[] = ["rakuten", "yahoo", "igdb"];

// 取得元ごとの結果（見つかったもの以外）
export const ATTEMPT_LABELS: Record<Exclude<AttemptStatus, "found">, string> = {
  empty: "見つかりませんでした",
  unsupported: "この探し方には対応していません",
  not_configured: "キーが設定されていません",
  rate_limited: "回数の制限にかかりました。少し待ってからやり直してください",
  error: "問い合わせに失敗しました",
};
