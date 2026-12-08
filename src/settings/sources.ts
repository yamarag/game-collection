import type { SourceId } from "../../relay/src/api-types";

export type { SourceId };

// 取得元の優先順（user_settings.source_priority）の決まりは、このファイルに置く。
// 設定画面・登録画面・取り込みの3つが、SettingsApi.fetchSourcePriority を通してこれを使う

// 初期の優先順（user_settings.source_priority の既定値と同じ）。知っている取得元の一覧も兼ねる
export const DEFAULT_SOURCE_PRIORITY: readonly SourceId[] = ["rakuten", "yahoo", "igdb"];

export const SOURCE_LABELS: Record<SourceId, { name: string; note: string }> = {
  rakuten: { name: "楽天ブックス", note: "JAN・タイトルで探せます" },
  yahoo: { name: "Yahoo!ショッピング", note: "JAN・タイトルで探せます" },
  igdb: { name: "IGDB", note: "タイトルだけ。英語の題名が中心です" },
};

const isSourceId = (v: unknown): v is SourceId => DEFAULT_SOURCE_PRIORITY.includes(v as SourceId);

// 保存されている順を整える。知っている名前だけを最初の出現で残し、抜けたものを初期の順で後ろに足す。
// 行がない（undefined・null）ときや配列でないときは初期の順になる。
// 足りない取得元を足すのは、設定画面は並べ替えるだけで取得元を外せないため（設計書）。
// 設定画面に出る順と探す順をそろえ、あとで取得元が増えても、保存済みの行のまま後ろで使われる
export function normalizeSourcePriority(value: unknown): SourceId[] {
  const known = Array.isArray(value) ? value.filter(isSourceId) : [];
  const order = [...new Set(known)];
  for (const id of DEFAULT_SOURCE_PRIORITY) if (!order.includes(id)) order.push(id);
  return order;
}

// 登録画面・取り込みで候補を探すときの順。読めなかったら初期の順で探す
// （設定画面は読めなかったことを画面に出すので、これを使わない）
export function orDefaultSourcePriority(load: Promise<SourceId[]>): Promise<SourceId[]> {
  return load.catch(() => [...DEFAULT_SOURCE_PRIORITY]);
}
