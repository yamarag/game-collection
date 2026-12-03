import type { Extra, Format, Kind } from "@/collection/filters";

export type FilterGroup = "kind" | "platform" | "condition" | "format" | "extras";

export const GROUP_TITLES: Record<FilterGroup, string> = {
  kind: "種類",
  platform: "機種",
  condition: "状態",
  format: "形態",
  extras: "付属",
};

export const KIND_LABELS: Record<Kind, string> = { soft: "ソフト", console: "ゲーム機" };
export const FORMAT_LABELS: Record<Format, string> = {
  package: "パッケージ",
  download: "ダウンロード",
};
export const EXTRA_LABELS: Record<Extra, string> = { box: "箱あり", manual: "説明書あり" };
