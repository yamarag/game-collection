import type { SourceId } from "../../relay/src/api-types";

export type { SourceId };

// 初期の優先順（user_settings.source_priority の既定値と同じ）
export const SOURCE_IDS: readonly SourceId[] = ["rakuten", "yahoo", "igdb"];

export const SOURCE_LABELS: Record<SourceId, { name: string; note: string }> = {
  rakuten: { name: "楽天ブックス", note: "JAN・タイトルで探せます" },
  yahoo: { name: "Yahoo!ショッピング", note: "JAN・タイトルで探せます" },
  igdb: { name: "IGDB", note: "タイトルだけ。英語の題名が中心です" },
};

const isSourceId = (v: unknown): v is SourceId => SOURCE_IDS.includes(v as SourceId);

// 保存されている順を整える。知っている名前だけを最初の出現で残し、抜けたものを初期の順で後ろに足す
export function normalizeSourcePriority(value: unknown): SourceId[] {
  const known = Array.isArray(value) ? value.filter(isSourceId) : [];
  const order = [...new Set(known)];
  for (const id of SOURCE_IDS) if (!order.includes(id)) order.push(id);
  return order;
}
