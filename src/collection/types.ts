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

export type Copy = {
  id: string;
  editionId: string;
  format: "package" | "download";
  condition: Condition | null;
  hasBox: boolean | null;
  hasManual: boolean | null;
  memo: string;
  createdAt: string;
};

export type Edition = {
  id: string;
  workId: string;
  platformId: string;
  editionName: string | null;
  jan: string | null;
  copies: Copy[];
};

export type Work = {
  id: string;
  title: string;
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
};

export type ConsoleModel = {
  id: string;
  platformId: string;
  modelNumber: string | null;
  colorEdition: string | null;
  jan: string | null;
  units: ConsoleUnit[];
};

export type Collection = {
  platforms: Platform[];
  works: Work[];
  consoleModels: ConsoleModel[];
  wishlistEditionIds: string[];
};
