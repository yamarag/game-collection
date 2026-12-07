import type { SourceId } from "../../relay/src/api-types";
import type { EditionInput } from "@/collection/api";
import type { ImageSource } from "@/images/upload";
import type { RegistrationTarget } from "@/register/matching";
import { uploadCover, type Deps } from "@/register/save";

export type WishDraft = {
  target: Extract<RegistrationTarget, { kind: "edition" | "work" }> | { kind: "new" };
  title: string;
  edition: EditionInput;
  source: SourceId | "manual";
  sourceRef: string | null;
  /** 新しい版に付けるパッケージ画像 */
  cover: ImageSource | null;
  memo: string;
};

/** パッケージ画像を中継役に保存してから（新しい版のときだけ）、購入予定に入れる */
export async function saveWishlistItem(
  deps: Deps,
  draft: WishDraft,
): Promise<{ already: boolean; coverFailed: boolean }> {
  const { target } = draft;
  if (target.kind === "edition") {
    const { already } = await deps.api.addWishlistItem({
      target: { kind: "edition", editionId: target.editionId },
      memo: draft.memo,
    });
    return { already, coverFailed: false };
  }
  const { imageKey, coverFailed } = await uploadCover(deps, draft.cover);
  const edition = { ...draft.edition, imageKey, source: draft.source, sourceRef: draft.sourceRef };
  const { already } = await deps.api.addWishlistItem({
    target:
      target.kind === "work"
        ? { kind: "work", workId: target.workId, edition }
        : { kind: "new", title: draft.title, edition },
    memo: draft.memo,
  });
  return { already, coverFailed };
}
