import type {
  CollectionApi,
  ConsoleModelInput,
  CopyInput,
  EditionInput,
  ImageChange,
  PhotoChanges,
  UnitInput,
} from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import { uploadImageSource, type ImageSource } from "@/images/upload";
import type { RelayApi } from "@/relay/client";

/** 1つの持ち物に付けられる写真の上限 */
export const PHOTO_MAX = 5;
export const NO_RELAY = "中継役のURLが設定されていないので、画像は付けられません";

export type PhotoEdit = { removeIds: string[]; addFiles: File[] };
/** `saved` は今の保存済み画像のまま */
export type CoverDraft = { kind: "saved" } | ImageSource | null;
export type EditDeps = { api: CollectionApi; relay: RelayApi | null; codec?: ImageCodec };

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function upload(relay: RelayApi, source: ImageSource, codec?: ImageCodec): Promise<string> {
  try {
    return await uploadImageSource(relay, source, codec);
  } catch (error) {
    throw new Error(`画像を保存できませんでした：${reason(error)}`, { cause: error });
  }
}

// 1枚ずつ保存する（同時に縮小すると端末のメモリを使いすぎるため）。1枚でも失敗したら書き換えない
async function uploadPhotos(deps: EditDeps, files: File[]): Promise<string[]> {
  if (files.length === 0) return [];
  if (!deps.relay) throw new Error(NO_RELAY);
  const keys: string[] = [];
  for (const file of files) {
    keys.push(await upload(deps.relay, { kind: "file", file }, deps.codec));
  }
  return keys;
}

async function coverChange(
  deps: EditDeps,
  cover: CoverDraft,
  savedKey: string | null,
): Promise<ImageChange> {
  if (cover === null) {
    return savedKey === null ? { kind: "keep" } : { kind: "set", imageKey: null };
  }
  if (cover.kind === "saved") return { kind: "keep" };
  if (!deps.relay) throw new Error(NO_RELAY);
  return { kind: "set", imageKey: await upload(deps.relay, cover, deps.codec) };
}

async function photoChanges(
  deps: EditDeps,
  edit: PhotoEdit,
  skipUpload = false,
): Promise<PhotoChanges> {
  // ダウンロード版は写真を持てない。データベースの関数がすべての写真を消す
  if (skipUpload) return { removeIds: [], addKeys: [] };
  return { removeIds: edit.removeIds, addKeys: await uploadPhotos(deps, edit.addFiles) };
}

/** 新しい写真を中継役に保存してから、データベースの関数で1本の情報を書き換える */
export async function saveCopyEdit(
  deps: EditDeps,
  copyId: string,
  input: CopyInput,
  edit: PhotoEdit,
): Promise<void> {
  const photos = await photoChanges(deps, edit, input.format === "download");
  await deps.api.updateCopy(copyId, input, photos);
}

export async function saveUnitEdit(
  deps: EditDeps,
  unitId: string,
  input: UnitInput,
  edit: PhotoEdit,
): Promise<void> {
  await deps.api.updateConsoleUnit(unitId, input, await photoChanges(deps, edit));
}

export async function saveEditionEdit(
  deps: EditDeps,
  editionId: string,
  input: EditionInput,
  cover: CoverDraft,
  savedKey: string | null,
  makeCover: boolean | null,
): Promise<void> {
  const image = await coverChange(deps, cover, savedKey);
  await deps.api.updateEdition(editionId, input, image, makeCover);
}

export async function saveConsoleModelEdit(
  deps: EditDeps,
  modelId: string,
  input: ConsoleModelInput,
  cover: CoverDraft,
  savedKey: string | null,
): Promise<void> {
  const image = await coverChange(deps, cover, savedKey);
  await deps.api.updateConsoleModel(modelId, input, image);
}
