import type { SupabaseClient } from "@supabase/supabase-js";
import type { SourceId } from "../../relay/src/api-types";
import type {
  Collection,
  Condition,
  ConsoleModel,
  Edition,
  Photo,
  Platform,
  PlatformColor,
  WishlistItem,
  Work,
} from "./types";

export type CopyInput =
  | { format: "download"; memo: string }
  | { format: "package"; condition: Condition; hasBox: boolean; hasManual: boolean; memo: string };
export type EditionInput = { platformId: string; editionName: string | null; jan: string | null };
export type UnitInput = {
  condition: Condition;
  hasBox: boolean;
  hasManual: boolean;
  hasAccessories: boolean;
  memo: string;
};
export type ConsoleModelInput = {
  platformId: string;
  modelNumber: string | null;
  colorEdition: string | null;
  jan: string | null;
};

/** 写真の変更：外す写真のIDと、足す写真のキー */
export type PhotoChanges = { removeIds: string[]; addKeys: string[] };
/** 画像の変更：keep は今のまま、set は差し替え（null で外す） */
export type ImageChange = { kind: "keep" } | { kind: "set"; imageKey: string | null };
const NO_PHOTO_CHANGES: PhotoChanges = { removeIds: [], addKeys: [] };
const KEEP_IMAGE: ImageChange = { kind: "keep" };

type ImageRef = string | null;
type SourceFields = { imageKey: ImageRef; source: SourceId | "manual"; sourceRef: string | null };
export type NewEdition = EditionInput & SourceFields;
export type NewConsoleModel = ConsoleModelInput & SourceFields;

export type SoftwareRegistration = {
  target:
    | { kind: "edition"; editionId: string }
    | { kind: "work"; workId: string; edition: NewEdition }
    | { kind: "new"; title: string; edition: NewEdition };
  copy: CopyInput;
  photoKeys: string[];
};

export type WishlistTarget =
  | { kind: "edition"; editionId: string }
  | { kind: "work"; workId: string; edition: NewEdition }
  | { kind: "new"; title: string; edition: NewEdition };

export type ConsoleRegistration = {
  target: { kind: "model"; modelId: string } | { kind: "new"; model: NewConsoleModel };
  unit: UnitInput;
  photoKeys: string[];
};

export const DEFAULT_SOURCE_PRIORITY: SourceId[] = ["rakuten", "yahoo", "igdb"];
const SOURCE_IDS = new Set<string>(DEFAULT_SOURCE_PRIORITY);

export interface CollectionApi {
  fetchCollection(): Promise<Collection>;
  updateWorkTitle(workId: string, title: string): Promise<void>;
  updateEdition(
    editionId: string,
    input: EditionInput,
    image?: ImageChange,
    cover?: boolean | null,
  ): Promise<void>;
  addCopy(editionId: string, input: CopyInput): Promise<void>;
  updateCopy(copyId: string, input: CopyInput, photos?: PhotoChanges): Promise<void>;
  deleteCopy(copyId: string): Promise<"copy" | "edition" | "work">;
  addEdition(workId: string, edition: EditionInput, copy: CopyInput): Promise<string>;
  moveEdition(editionId: string, targetWorkId: string | null): Promise<string>;
  updateConsoleModel(modelId: string, input: ConsoleModelInput, image?: ImageChange): Promise<void>;
  addConsoleUnit(modelId: string, input: UnitInput): Promise<void>;
  updateConsoleUnit(unitId: string, input: UnitInput, photos?: PhotoChanges): Promise<void>;
  deleteConsoleUnit(unitId: string): Promise<"unit" | "model">;
  registerSoftware(input: SoftwareRegistration): Promise<{ workId: string; editionId: string }>;
  registerConsole(input: ConsoleRegistration): Promise<{ modelId: string }>;
  /** user_settings.source_priority。行がなければ既定の順。知らない名前と重複は除く */
  fetchSourcePriority(): Promise<SourceId[]>;
  /** 購入予定に入れる。同じ版がすでにあれば新しい行は作らず already: true */
  addWishlistItem(input: {
    target: WishlistTarget;
    memo: string;
  }): Promise<{ itemId: string; already: boolean }>;
  updateWishlistMemo(itemId: string, memo: string): Promise<void>;
  deleteWishlistItem(itemId: string): Promise<"item" | "edition" | "work">;
  /** 「買った」：registerSoftware と同じ登録をして、購入予定から外す */
  registerPurchase(
    wishlistItemId: string,
    input: SoftwareRegistration,
  ): Promise<{ workId: string; editionId: string }>;
}

type DbError = { message: string; code?: string } | null;

// Supabase のエラーを日本語の Error にして投げる
function check(error: DbError, prefix: string): void {
  if (error?.code === NOT_FOUND_CODE) throw new NotFoundError();
  if (error) throw new Error(`${prefix}：${REASONS[error.message] ?? error.message}`);
}
// 関数が返す英語の理由を、画面に出す日本語に置き換える表
const REASONS: Record<string, string> = {
  "download copies cannot have photos": "ダウンロード版には写真を付けられません",
  "photo limit exceeded": "写真は5枚までです",
};
const saveFailed = "保存できませんでした";
const deleteFailed = "削除できませんでした";
// 関数が対象の行を見つけられなかったときの Postgres のエラーコード
const NOT_FOUND_CODE = "P0002";
const notFound = "対象が見つかりません。ほかの画面で消された可能性があります。";

/** 関数が対象の行を見つけられなかった（ほかの画面で消された）。画面はこれを見て読み直す */
export class NotFoundError extends Error {
  constructor() {
    super(notFound);
    this.name = "NotFoundError";
  }
}
const loadFailed = "読み込めませんでした";

export function toCopyRow(input: CopyInput) {
  if (input.format === "download") {
    return {
      format: "download",
      condition: null,
      has_box: null,
      has_manual: null,
      memo: input.memo,
    };
  }
  return {
    format: "package",
    condition: input.condition,
    has_box: input.hasBox,
    has_manual: input.hasManual,
    memo: input.memo,
  };
}

const toModelRow = (i: ConsoleModelInput) => ({
  platform_id: i.platformId,
  model_number: i.modelNumber,
  color_edition: i.colorEdition,
  jan: i.jan,
});
const toUnitRow = (i: UnitInput) => ({
  condition: i.condition,
  has_box: i.hasBox,
  has_manual: i.hasManual,
  has_accessories: i.hasAccessories,
  memo: i.memo,
});

/* eslint-disable @typescript-eslint/no-explicit-any -- 行の型は Supabase の生成型がないので、ここで camelCase に直す */
const toPhotos = (rows: any[] | null | undefined): Photo[] =>
  [...(rows ?? [])]
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
    .map((r) => ({ id: r.id, imageKey: r.image_key }));
const toCopy = (r: any) => ({
  id: r.id,
  editionId: r.edition_id,
  format: r.format,
  condition: r.condition,
  hasBox: r.has_box,
  hasManual: r.has_manual,
  memo: r.memo,
  createdAt: r.created_at,
  photos: toPhotos(r.photos),
});
const toEdition = (r: any): Edition => ({
  id: r.id,
  workId: r.work_id,
  platformId: r.platform_id,
  editionName: r.edition_name,
  jan: r.jan,
  imageKey: r.image_key ?? null,
  source: r.source ?? null,
  sourceRef: r.source_ref ?? null,
  copies: (r.copies ?? []).map(toCopy),
});
const toWork = (r: any): Work => ({
  id: r.id,
  title: r.title,
  coverImageKey: r.cover_image_key ?? null,
  createdAt: r.created_at,
  editions: (r.editions ?? []).map(toEdition),
});
const toUnit = (r: any) => ({
  id: r.id,
  consoleModelId: r.console_model_id,
  condition: r.condition,
  hasBox: r.has_box,
  hasManual: r.has_manual,
  hasAccessories: r.has_accessories,
  memo: r.memo,
  createdAt: r.created_at,
  photos: toPhotos(r.photos),
});
const toModel = (r: any): ConsoleModel => ({
  id: r.id,
  platformId: r.platform_id,
  modelNumber: r.model_number,
  colorEdition: r.color_edition,
  jan: r.jan,
  imageKey: r.image_key ?? null,
  units: (r.console_units ?? []).map(toUnit),
});
const toWishlistItem = (r: any): WishlistItem => ({
  id: r.id,
  editionId: r.edition_id,
  memo: r.memo,
  createdAt: r.created_at,
});
const toPlatform = (r: any): Platform => ({
  id: r.id,
  name: r.name,
  shortLabel: r.short_label,
  color: r.color as PlatformColor,
  sortOrder: r.sort_order,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

const PHOTO_COLUMNS = "photos(id, image_key, created_at)";
const COPY_COLUMNS = `id, edition_id, format, condition, has_box, has_manual, memo, created_at, ${PHOTO_COLUMNS}`;
const UNIT_COLUMNS = `id, console_model_id, condition, has_box, has_manual, has_accessories, memo, created_at, ${PHOTO_COLUMNS}`;

// supabase/config.jsonc の api.max_rows と同じ。これを超える行は1回の読み込みでは返らない
const PAGE = 1000;

// 一番上の表を、PAGE 件ずつ id 順に最後まで読む（件数が max_rows を超えても取りこぼさない）
async function fetchAll(
  query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: DbError }>,
): Promise<{ data: unknown[]; error: DbError }> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return { data: rows, error: null };
  }
}

type RegisterResult = { work_id: string; edition_id: string };

// 作品・版の引数（register_software と add_wishlist_item で共通）
function editionArgs(
  target: SoftwareRegistration["target"] | WishlistTarget,
): Record<string, string | null> {
  const edition = target.kind === "edition" ? null : target.edition;
  return {
    p_work_id: target.kind === "work" ? target.workId : null,
    p_title: target.kind === "new" ? target.title : null,
    p_edition_id: target.kind === "edition" ? target.editionId : null,
    p_platform_id: edition?.platformId ?? null,
    p_edition_name: edition?.editionName ?? null,
    p_jan: edition?.jan ?? null,
    p_image_key: edition?.imageKey ?? null,
    p_source: edition?.source ?? null,
    p_source_ref: edition?.sourceRef ?? null,
  };
}

// register_software の引数（register_purchase も、この前に購入予定のIDを足して使う）
function softwareArgs({ target, copy, photoKeys }: SoftwareRegistration) {
  const row = toCopyRow(copy);
  return {
    ...editionArgs(target),
    p_format: row.format,
    p_condition: row.condition,
    p_has_box: row.has_box,
    p_has_manual: row.has_manual,
    p_memo: row.memo,
    p_photo_keys: photoKeys,
  };
}

export function createCollectionApi(client: SupabaseClient): CollectionApi {
  async function update(table: string, id: string, row: object) {
    const { data, error } = await client.from(table).update(row).eq("id", id).select("id");
    check(error, saveFailed);
    // 行レベルセキュリティや削除済みで0行しか当たらないときも、エラーにならず成功に見えてしまう
    if (!data || data.length === 0) {
      throw new Error("保存する対象が見つかりません。ほかの画面で消された可能性があります。");
    }
  }
  async function insert(table: string, row: object) {
    const { error } = await client.from(table).insert(row);
    check(error, saveFailed);
  }
  async function rpc<T>(fn: string, args: object, prefix = saveFailed): Promise<T> {
    const { data, error } = await client.rpc(fn, args);
    check(error, prefix);
    return data as T;
  }

  return {
    async fetchCollection() {
      const [platforms, works, models, wishlist] = await Promise.all([
        client
          .from("platforms")
          .select("id, name, short_label, color, sort_order")
          .order("sort_order"),
        fetchAll((from, to) =>
          client
            .from("works")
            .select(
              `id, title, cover_image_key, created_at, editions(id, work_id, platform_id, edition_name, jan, image_key, source, source_ref, copies(${COPY_COLUMNS}))`,
            )
            .order("id")
            .range(from, to),
        ),
        fetchAll((from, to) =>
          client
            .from("console_models")
            .select(
              `id, platform_id, model_number, color_edition, jan, image_key, console_units(${UNIT_COLUMNS})`,
            )
            .order("id")
            .range(from, to),
        ),
        fetchAll((from, to) =>
          client
            .from("wishlist_items")
            .select("id, edition_id, memo, created_at")
            .order("id")
            .range(from, to),
        ),
      ]);
      for (const r of [platforms, works, models, wishlist]) check(r.error, loadFailed);
      return {
        platforms: (platforms.data ?? []).map(toPlatform),
        works: works.data.map(toWork),
        consoleModels: models.data.map(toModel),
        wishlistEditionIds: wishlist.data.map((r) => (r as { edition_id: string }).edition_id),
        wishlist: wishlist.data.map(toWishlistItem),
      };
    },
    updateWorkTitle: (workId, title) => update("works", workId, { title }),
    updateEdition(editionId, input, image = KEEP_IMAGE, cover = null) {
      return rpc("update_edition", {
        p_edition_id: editionId,
        p_platform_id: input.platformId,
        p_edition_name: input.editionName,
        p_jan: input.jan,
        p_set_image: image.kind === "set",
        p_image_key: image.kind === "set" ? image.imageKey : null,
        p_cover: cover,
      });
    },
    addCopy: (editionId, input) => insert("copies", { edition_id: editionId, ...toCopyRow(input) }),
    updateCopy(copyId, input, photos = NO_PHOTO_CHANGES) {
      const row = toCopyRow(input);
      return rpc("update_copy", {
        p_copy_id: copyId,
        p_format: row.format,
        p_condition: row.condition,
        p_has_box: row.has_box,
        p_has_manual: row.has_manual,
        p_memo: row.memo,
        p_remove_photo_ids: photos.removeIds,
        p_add_photo_keys: photos.addKeys,
      });
    },
    deleteCopy: (copyId) => rpc("delete_copy", { p_copy_id: copyId }, deleteFailed),
    addEdition(workId, edition, copy) {
      const row = toCopyRow(copy);
      return rpc("add_edition", {
        p_work_id: workId,
        p_platform_id: edition.platformId,
        p_edition_name: edition.editionName,
        p_jan: edition.jan,
        p_format: row.format,
        p_condition: row.condition,
        p_has_box: row.has_box,
        p_has_manual: row.has_manual,
        p_memo: row.memo,
      });
    },
    moveEdition: (editionId, targetWorkId) =>
      rpc("move_edition", { p_edition_id: editionId, p_target_work_id: targetWorkId }),
    updateConsoleModel: (modelId, input, image = KEEP_IMAGE) =>
      update("console_models", modelId, {
        ...toModelRow(input),
        ...(image.kind === "set" ? { image_key: image.imageKey } : {}),
      }),
    addConsoleUnit: (modelId, input) =>
      insert("console_units", { console_model_id: modelId, ...toUnitRow(input) }),
    updateConsoleUnit(unitId, input, photos = NO_PHOTO_CHANGES) {
      return rpc("update_console_unit", {
        p_unit_id: unitId,
        p_condition: input.condition,
        p_has_box: input.hasBox,
        p_has_manual: input.hasManual,
        p_has_accessories: input.hasAccessories,
        p_memo: input.memo,
        p_remove_photo_ids: photos.removeIds,
        p_add_photo_keys: photos.addKeys,
      });
    },
    deleteConsoleUnit: (unitId) => rpc("delete_console_unit", { p_unit_id: unitId }, deleteFailed),
    async registerSoftware(input) {
      const result = await rpc<RegisterResult>("register_software", softwareArgs(input));
      return { workId: result.work_id, editionId: result.edition_id };
    },
    async registerPurchase(wishlistItemId, input) {
      const result = await rpc<RegisterResult>("register_purchase", {
        p_wishlist_item_id: wishlistItemId,
        ...softwareArgs(input),
      });
      return { workId: result.work_id, editionId: result.edition_id };
    },
    async registerConsole({ target, unit, photoKeys }) {
      const model = target.kind === "new" ? target.model : null;
      const result = await rpc<{ model_id: string }>("register_console", {
        p_model_id: target.kind === "model" ? target.modelId : null,
        p_platform_id: model?.platformId ?? null,
        p_model_number: model?.modelNumber ?? null,
        p_color_edition: model?.colorEdition ?? null,
        p_jan: model?.jan ?? null,
        p_image_key: model?.imageKey ?? null,
        p_source: model?.source ?? null,
        p_source_ref: model?.sourceRef ?? null,
        p_condition: unit.condition,
        p_has_box: unit.hasBox,
        p_has_manual: unit.hasManual,
        p_has_accessories: unit.hasAccessories,
        p_memo: unit.memo,
        p_photo_keys: photoKeys,
      });
      return { modelId: result.model_id };
    },
    async fetchSourcePriority() {
      const { data, error } = await client
        .from("user_settings")
        .select("source_priority")
        .maybeSingle();
      check(error, loadFailed);
      const saved = (data?.source_priority ?? DEFAULT_SOURCE_PRIORITY) as string[];
      const order = [...new Set(saved)].filter((s): s is SourceId => SOURCE_IDS.has(s));
      return order.length > 0 ? order : DEFAULT_SOURCE_PRIORITY;
    },
    async addWishlistItem({ target, memo }) {
      const result = await rpc<{ item_id: string; already: boolean }>("add_wishlist_item", {
        ...editionArgs(target),
        p_memo: memo,
      });
      return { itemId: result.item_id, already: result.already };
    },
    updateWishlistMemo: (itemId, memo) => update("wishlist_items", itemId, { memo }),
    deleteWishlistItem: (itemId) =>
      rpc("delete_wishlist_item", { p_item_id: itemId }, deleteFailed),
  };
}
