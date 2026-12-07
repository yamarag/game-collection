// 購入予定のタブに並べる行
import { workImageKey } from "@/collection/shelf";
import type { Collection, Edition, WishlistItem, Work } from "@/collection/types";

export type WishlistEntry = {
  item: WishlistItem;
  workId: string;
  title: string;
  editionName: string | null;
  platformId: string;
  /** 版の画像、なければ作品の表紙にする画像 */
  imageKey: string | null;
  /** その版を手元に持っている本数（「もう持っています」） */
  ownedCopies: number;
};

function editionIndex(collection: Collection) {
  const index = new Map<string, { work: Work; edition: Edition }>();
  for (const work of collection.works) {
    for (const edition of work.editions) index.set(edition.id, { work, edition });
  }
  return index;
}

/** 追加日時の新しい順。platformFilter が空でなければ、その機種のものだけ */
export function wishlistEntries(
  collection: Collection,
  platformFilter: ReadonlySet<string>,
): WishlistEntry[] {
  const index = editionIndex(collection);
  const entries: WishlistEntry[] = [];
  for (const item of collection.wishlist ?? []) {
    const found = index.get(item.editionId);
    if (!found) continue;
    const { work, edition } = found;
    if (platformFilter.size > 0 && !platformFilter.has(edition.platformId)) continue;
    entries.push({
      item,
      workId: work.id,
      title: work.title,
      editionName: edition.editionName,
      platformId: edition.platformId,
      imageKey: edition.imageKey ?? workImageKey(work),
      ownedCopies: edition.copies.length,
    });
  }
  return entries.sort((a, b) =>
    a.item.createdAt < b.item.createdAt ? 1 : a.item.createdAt > b.item.createdAt ? -1 : 0,
  );
}

/** 購入予定にある機種ごとの件数 */
export function wishlistPlatformCounts(collection: Collection): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of wishlistEntries(collection, new Set())) {
    counts.set(entry.platformId, (counts.get(entry.platformId) ?? 0) + 1);
  }
  return counts;
}
