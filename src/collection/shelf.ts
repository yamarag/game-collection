import type { Collection, ConsoleModel, Platform, Work } from "./types";
import type { Condition } from "@/lib/condition";

export type ListSort = "title" | "newest";

export type FilterUnit = {
  platformId: string;
  format: "package" | "download";
  condition: Condition | null;
  hasBox: boolean | null;
  hasManual: boolean | null;
};

export type ShelfItem = {
  kind: "soft" | "console";
  id: string;
  title: string;
  platformIds: string[];
  count: number;
  latestAt: string;
  units: FilterUnit[];
  /** 棚に出す画像。ソフトは作品の代表画像、なければ画像がある最初の版の画像 */
  imageKey: string | null;
};

export function consoleTitle(model: ConsoleModel, platform: Platform): string {
  return model.colorEdition ? `${platform.name} ${model.colorEdition}` : platform.name;
}

function latest(dates: string[]): string {
  return dates.reduce((a, b) => (a >= b ? a : b));
}

/** 作品の表紙にする画像：作品の代表画像、なければ画像のある最初の版 */
export function workImageKey(work: Work): string | null {
  return work.coverImageKey ?? work.editions.find((e) => e.imageKey)?.imageKey ?? null;
}

export function toShelfItems(collection: Collection): ShelfItem[] {
  const order = new Map(collection.platforms.map((p) => [p.id, p.sortOrder]));
  const rank = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER;
  const sortedUnique = (ids: string[]) => [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
  const items: ShelfItem[] = [];

  for (const work of collection.works) {
    const units: FilterUnit[] = [];
    const dates: string[] = [];
    for (const edition of work.editions) {
      for (const copy of edition.copies) {
        units.push({
          platformId: edition.platformId,
          format: copy.format,
          condition: copy.condition,
          hasBox: copy.hasBox,
          hasManual: copy.hasManual,
        });
        dates.push(copy.createdAt);
      }
    }
    if (units.length === 0) continue;
    items.push({
      kind: "soft",
      id: work.id,
      title: work.title,
      platformIds: sortedUnique(units.map((u) => u.platformId)),
      count: units.length,
      latestAt: latest(dates),
      units,
      imageKey: workImageKey(work),
    });
  }

  const platformById = new Map(collection.platforms.map((p) => [p.id, p]));
  for (const model of collection.consoleModels) {
    const platform = platformById.get(model.platformId);
    if (!platform || model.units.length === 0) continue;
    items.push({
      kind: "console",
      id: model.id,
      title: consoleTitle(model, platform),
      platformIds: [model.platformId],
      count: model.units.length,
      latestAt: latest(model.units.map((u) => u.createdAt)),
      units: model.units.map((u) => ({
        platformId: model.platformId,
        format: "package",
        condition: u.condition,
        hasBox: u.hasBox,
        hasManual: u.hasManual,
      })),
      imageKey: model.imageKey ?? null,
    });
  }
  return items;
}

const titleCollator = new Intl.Collator("ja", { numeric: true });
// タイトル順（数字は数として比べる）。一覧と移し先の候補で同じ並びにする
export const compareTitles = (a: string, b: string): number => titleCollator.compare(a, b);

export function sortShelfItems(items: ShelfItem[], sort: ListSort): ShelfItem[] {
  const copy = [...items];
  if (sort === "newest") {
    return copy.sort((a, b) =>
      a.latestAt < b.latestAt ? 1 : a.latestAt > b.latestAt ? -1 : compareTitles(a.title, b.title),
    );
  }
  return copy.sort((a, b) => compareTitles(a.title, b.title));
}
