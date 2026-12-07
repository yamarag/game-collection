// iPhone の検索：所持品と購入予定を、タイトルか JAN でまとめて探す（外部の取得元は使わない）
import { normalizeForSearch } from "@/collection/search";
import { compareTitles, consoleTitle, workImageKey } from "@/collection/shelf";
import type { Collection, Edition } from "@/collection/types";
import { normalizeJanInput } from "@/register/jan";

export type SearchQuery = { kind: "jan"; jan: string } | { kind: "title"; text: string };

/** 欄の文字を探し方にする。8桁・13桁の数字なら JAN、空白だけなら null、ほかはタイトル */
export function parseSearchInput(text: string): SearchQuery | null {
  const jan = normalizeJanInput(text);
  if (jan) return { kind: "jan", jan };
  const trimmed = text.trim();
  return trimmed === "" ? null : { kind: "title", text: trimmed };
}

export type WishedEdition = { itemId: string; editionId: string; platformId: string };

type HitBase = {
  id: string;
  title: string;
  imageKey: string | null;
  /** 手元の1本（1台）の機種。機種マスターの並び順、重複なし */
  platformIds: string[];
  count: number;
};
export type SearchHit =
  | (HitBase & { kind: "work"; status: "owned" | "wished"; wished: WishedEdition[] })
  | (HitBase & { kind: "console"; status: "owned"; wished: [] });

export function searchCollection(collection: Collection, query: SearchQuery): SearchHit[] {
  const order = new Map(collection.platforms.map((p) => [p.id, p.sortOrder]));
  const rank = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER;
  const sortedUnique = (ids: string[]) => [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
  // 版ごとの購入予定（同じ版が2つあれば最初の1つ）
  const wishByEdition = new Map<string, string>();
  for (const item of collection.wishlist ?? []) {
    if (!wishByEdition.has(item.editionId)) wishByEdition.set(item.editionId, item.id);
  }
  const titleKey = query.kind === "title" ? normalizeForSearch(query.text) : "";
  const titleMatches = (title: string) => normalizeForSearch(title).includes(titleKey);

  const hits: SearchHit[] = [];
  for (const work of collection.works) {
    // タイトルは作品全体、JAN はその JAN の版だけを見る
    let editions: Edition[];
    if (query.kind === "jan") editions = work.editions.filter((e) => e.jan === query.jan);
    else editions = titleMatches(work.title) ? work.editions : [];

    const owned = editions.filter((e) => e.copies.length > 0);
    const wished = editions.flatMap((e): WishedEdition[] => {
      const itemId = wishByEdition.get(e.id);
      return itemId ? [{ itemId, editionId: e.id, platformId: e.platformId }] : [];
    });
    if (owned.length === 0 && wished.length === 0) continue;
    const count = owned.reduce((n, e) => n + e.copies.length, 0);
    hits.push({
      kind: "work",
      id: work.id,
      title: work.title,
      imageKey: workImageKey(work),
      platformIds: sortedUnique(owned.map((e) => e.platformId)),
      count,
      status: count > 0 ? "owned" : "wished",
      wished,
    });
  }

  const platformById = new Map(collection.platforms.map((p) => [p.id, p]));
  for (const model of collection.consoleModels) {
    const platform = platformById.get(model.platformId);
    if (!platform || model.units.length === 0) continue;
    const title = consoleTitle(model, platform);
    const matches = query.kind === "jan" ? model.jan === query.jan : titleMatches(title);
    if (!matches) continue;
    hits.push({
      kind: "console",
      id: model.id,
      title,
      imageKey: model.imageKey ?? null,
      platformIds: [model.platformId],
      count: model.units.length,
      status: "owned",
      wished: [],
    });
  }

  return hits.sort((a, b) => compareTitles(a.title, b.title));
}
