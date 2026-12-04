import type { PlatformColor } from "../collection/types";

// 機種の9色と画面の名前（データベースの check と同じ並び）
export const PLATFORM_COLORS: readonly { color: PlatformColor; label: string }[] = [
  { color: "red", label: "赤" },
  { color: "orange", label: "オレンジ" },
  { color: "yellow", label: "黄" },
  { color: "green", label: "緑" },
  { color: "aqua", label: "水色" },
  { color: "blue", label: "青" },
  { color: "violet", label: "紫" },
  { color: "magenta", label: "マゼンタ" },
  { color: "gray", label: "灰" },
];
