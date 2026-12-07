import type { Condition } from "../lib/condition";

export type { Condition };

export type PlatformColor =
  "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "violet" | "magenta" | "gray";

export type Platform = {
  id: string;
  name: string;
  shortLabel: string;
  color: PlatformColor;
  sortOrder: number;
};

// 状態の写真。画像そのものは中継役の R2 にあり、imageKey で署名URLを頼む
export type Photo = { id: string; imageKey: string };

// 画像の項目は fetchCollection が必ず埋める。テストの見本で省けるよう任意にしている
export type Copy = {
  id: string;
  editionId: string;
  format: "package" | "download";
  condition: Condition | null;
  hasBox: boolean | null;
  hasManual: boolean | null;
  memo: string;
  createdAt: string;
  photos?: Photo[];
};

export type Edition = {
  id: string;
  workId: string;
  platformId: string;
  editionName: string | null;
  jan: string | null;
  imageKey?: string | null;
  source?: string | null;
  sourceRef?: string | null;
  copies: Copy[];
};

export type Work = {
  id: string;
  title: string;
  coverImageKey?: string | null;
  createdAt: string;
  editions: Edition[];
};

export type ConsoleUnit = {
  id: string;
  consoleModelId: string;
  condition: Condition;
  hasBox: boolean;
  hasManual: boolean;
  hasAccessories: boolean;
  memo: string;
  createdAt: string;
  photos?: Photo[];
};

export type ConsoleModel = {
  id: string;
  platformId: string;
  modelNumber: string | null;
  colorEdition: string | null;
  jan: string | null;
  imageKey?: string | null;
  units: ConsoleUnit[];
};

// 購入予定（ほしいもの）。版を指し、所持品の一覧・件数・絞り込みには混ぜない
export type WishlistItem = { id: string; editionId: string; memo: string; createdAt: string };

export type Collection = {
  platforms: Platform[];
  works: Work[];
  consoleModels: ConsoleModel[];
  wishlistEditionIds: string[];
  /** fetchCollection は必ず埋める。テストの見本で省けるよう任意にしている */
  wishlist?: WishlistItem[];
};
