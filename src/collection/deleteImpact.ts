import type { Collection } from "./types";

// delete_copy（データベースの関数）と同じ判定：消したあと、どこまで消えるか
export function deleteImpact(collection: Collection, copyId: string): "copy" | "edition" | "work" {
  for (const work of collection.works) {
    const edition = work.editions.find((e) => e.copies.some((c) => c.id === copyId));
    if (!edition) continue;
    if (edition.copies.length > 1 || collection.wishlistEditionIds.includes(edition.id))
      return "copy";
    return work.editions.length > 1 ? "edition" : "work";
  }
  throw new Error("1本が見つかりません");
}
