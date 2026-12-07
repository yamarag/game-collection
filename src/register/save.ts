import type { SourceId } from "../../relay/src/api-types";
import type {
  CollectionApi,
  ConsoleModelInput,
  CopyInput,
  EditionInput,
  SoftwareRegistration,
  UnitInput,
} from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import { uploadImageSource, type ImageSource } from "@/images/upload";
import type { RelayApi } from "@/relay/client";
import type { RegistrationTarget } from "./matching";

type NewTarget = { kind: "new" };
type Common = {
  source: SourceId | "manual";
  sourceRef: string | null;
  /** 新しい版・機種の情報に付けるパッケージ画像 */
  cover: ImageSource | null;
  /** 縮小前の状態の写真（5枚まで） */
  photos: Blob[];
};

export type RegistrationDraft =
  | ({
      kind: "soft";
      target: Extract<RegistrationTarget, { kind: "edition" | "work" }> | NewTarget;
      title: string;
      edition: EditionInput;
      copy: CopyInput;
      /** 「買った」から来たとき：登録したら、この購入予定から外す */
      wishlistItemId?: string;
    } & Common)
  | ({
      kind: "console";
      target: Extract<RegistrationTarget, { kind: "model" }> | NewTarget;
      model: ConsoleModelInput;
      unit: UnitInput;
    } & Common);

export type Deps = { api: CollectionApi; relay: RelayApi | null; codec?: ImageCodec };

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// 1枚ずつ保存する（同時に縮小すると端末のメモリを使いすぎるため）。1枚でも失敗したら登録しない
async function uploadPhotos(deps: Deps, photos: Blob[]): Promise<string[]> {
  if (photos.length === 0) return [];
  if (!deps.relay) throw new Error("写真を保存できませんでした：中継役のURLが設定されていません");
  const keys: string[] = [];
  for (const file of photos) {
    try {
      keys.push(await uploadImageSource(deps.relay, { kind: "file", file }, deps.codec));
    } catch (error) {
      throw new Error(`写真を保存できませんでした：${reason(error)}`, { cause: error });
    }
  }
  return keys;
}

// パッケージ画像は失敗しても登録を止めない（後から詳細の画面で付けられる）
export async function uploadCover(deps: Deps, cover: ImageSource | null) {
  if (!cover || !deps.relay) return { imageKey: null, coverFailed: false };
  try {
    return { imageKey: await uploadImageSource(deps.relay, cover, deps.codec), coverFailed: false };
  } catch {
    return { imageKey: null, coverFailed: true };
  }
}

/** 写真・パッケージ画像を中継役に保存してから、データベースの関数で1本・1台を登録する */
export async function saveRegistration(
  deps: Deps,
  draft: RegistrationDraft,
): Promise<{ coverFailed: boolean }> {
  const sourceFields = { source: draft.source, sourceRef: draft.sourceRef };

  if (draft.kind === "soft") {
    const photoKeys = await uploadPhotos(
      deps,
      draft.copy.format === "download" ? [] : draft.photos,
    );
    const { target, wishlistItemId } = draft;
    const register = (input: SoftwareRegistration) =>
      wishlistItemId
        ? deps.api.registerPurchase(wishlistItemId, input)
        : deps.api.registerSoftware(input);
    if (target.kind === "edition") {
      await register({
        target: { kind: "edition", editionId: target.editionId },
        copy: draft.copy,
        photoKeys,
      });
      return { coverFailed: false };
    }
    const { imageKey, coverFailed } = await uploadCover(deps, draft.cover);
    const edition = { ...draft.edition, imageKey, ...sourceFields };
    await register({
      target:
        target.kind === "work"
          ? { kind: "work", workId: target.workId, edition }
          : { kind: "new", title: draft.title, edition },
      copy: draft.copy,
      photoKeys,
    });
    return { coverFailed };
  }

  const photoKeys = await uploadPhotos(deps, draft.photos);
  const { target } = draft;
  if (target.kind === "model") {
    await deps.api.registerConsole({
      target: { kind: "model", modelId: target.modelId },
      unit: draft.unit,
      photoKeys,
    });
    return { coverFailed: false };
  }
  const { imageKey, coverFailed } = await uploadCover(deps, draft.cover);
  await deps.api.registerConsole({
    target: { kind: "new", model: { ...draft.model, imageKey, ...sourceFields } },
    unit: draft.unit,
    photoKeys,
  });
  return { coverFailed };
}
