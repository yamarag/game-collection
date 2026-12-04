import { DEFAULT_PLATFORMS } from "../../scripts/lib/default-platforms";
import type { Collection, Platform } from "../collection/types";
import { DUPLICATE_NAME, type PlatformInput } from "./api";

export const NAME_MAX = 40;
export const SHORT_LABEL_MAX = 6;

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

// 前後の空白を除いた、見た目の文字数（絵文字や濁点の結合文字も1文字）
export function labelLength(value: string): number {
  return [...segmenter.segment(value.trim())].length;
}

// 入力のエラーの文。others には、重複を確かめる相手（編集のときは自分を除いた機種）を渡す
export function validatePlatformInput(
  input: PlatformInput,
  others: readonly Platform[],
): { name?: string; shortLabel?: string } {
  const errors: { name?: string; shortLabel?: string } = {};
  const name = input.name.trim();
  if (!name) errors.name = "名前を入れてください";
  else if (labelLength(name) > NAME_MAX) errors.name = `名前は${NAME_MAX}文字までです`;
  else if (others.some((p) => p.name.trim() === name)) errors.name = DUPLICATE_NAME;
  const shortLabel = input.shortLabel.trim();
  if (!shortLabel) errors.shortLabel = "略称を入れてください";
  else if (labelLength(shortLabel) > SHORT_LABEL_MAX)
    errors.shortLabel = `略称は${SHORT_LABEL_MAX}文字までです`;
  return errors;
}

const defaultNames = new Set(DEFAULT_PLATFORMS.map((p) => p.name));

// 機種マスターの初期値の名前か。中継役は取得元の機種名をこの名前に直して返す
export function isDefaultPlatformName(name: string): boolean {
  return defaultNames.has(name);
}

// 初期値の名前を別の名前に変えるときは、取得元との自動の対応づけが効かなくなると注意する
export function shouldWarnRename(originalName: string, nextName: string): boolean {
  return isDefaultPlatformName(originalName) && nextName.trim() !== originalName;
}

export type PlatformUsage = { copies: number; units: number };

// 機種ごとの、手元の1本の数と手元の1台の数
export function platformUsage(collection: Collection): Map<string, PlatformUsage> {
  const usage = new Map<string, PlatformUsage>();
  const entry = (id: string) => {
    let u = usage.get(id);
    if (!u) usage.set(id, (u = { copies: 0, units: 0 }));
    return u;
  };
  for (const work of collection.works)
    for (const edition of work.editions) entry(edition.platformId).copies += edition.copies.length;
  for (const model of collection.consoleModels) entry(model.platformId).units += model.units.length;
  return usage;
}

export function usageText(usage: PlatformUsage | undefined): string {
  const parts: string[] = [];
  if (usage?.copies) parts.push(`ソフト ${usage.copies}本`);
  if (usage?.units) parts.push(`ゲーム機 ${usage.units}台`);
  return parts.length ? parts.join("・") : "まだ使っていません";
}
