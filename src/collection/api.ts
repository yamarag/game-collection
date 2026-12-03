import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Collection,
  Condition,
  ConsoleModel,
  Edition,
  Platform,
  PlatformColor,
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

export interface CollectionApi {
  fetchCollection(): Promise<Collection>;
  updateWorkTitle(workId: string, title: string): Promise<void>;
  updateEdition(editionId: string, input: EditionInput): Promise<void>;
  addCopy(editionId: string, input: CopyInput): Promise<void>;
  updateCopy(copyId: string, input: CopyInput): Promise<void>;
  deleteCopy(copyId: string): Promise<"copy" | "edition" | "work">;
  addEdition(workId: string, edition: EditionInput, copy: CopyInput): Promise<string>;
  moveEdition(editionId: string, targetWorkId: string | null): Promise<string>;
  updateConsoleModel(modelId: string, input: ConsoleModelInput): Promise<void>;
  addConsoleUnit(modelId: string, input: UnitInput): Promise<void>;
  updateConsoleUnit(unitId: string, input: UnitInput): Promise<void>;
  deleteConsoleUnit(unitId: string): Promise<"unit" | "model">;
}

type DbError = { message: string; code?: string } | null;

// Supabase のエラーを日本語の Error にして投げる
function check(error: DbError, prefix: string): void {
  if (error?.code === NOT_FOUND_CODE) throw new Error(notFound);
  if (error) throw new Error(`${prefix}：${error.message}`);
}
const saveFailed = "保存できませんでした";
const deleteFailed = "削除できませんでした";
// 関数が対象の行を見つけられなかったときの Postgres のエラーコード
const NOT_FOUND_CODE = "P0002";
const notFound = "対象が見つかりません。ほかの画面で消された可能性があります。";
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

const toEditionRow = (i: EditionInput) => ({
  platform_id: i.platformId,
  edition_name: i.editionName,
  jan: i.jan,
});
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
const toCopy = (r: any) => ({
  id: r.id,
  editionId: r.edition_id,
  format: r.format,
  condition: r.condition,
  hasBox: r.has_box,
  hasManual: r.has_manual,
  memo: r.memo,
  createdAt: r.created_at,
});
const toEdition = (r: any): Edition => ({
  id: r.id,
  workId: r.work_id,
  platformId: r.platform_id,
  editionName: r.edition_name,
  jan: r.jan,
  copies: (r.copies ?? []).map(toCopy),
});
const toWork = (r: any): Work => ({
  id: r.id,
  title: r.title,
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
});
const toModel = (r: any): ConsoleModel => ({
  id: r.id,
  platformId: r.platform_id,
  modelNumber: r.model_number,
  colorEdition: r.color_edition,
  jan: r.jan,
  units: (r.console_units ?? []).map(toUnit),
});
const toPlatform = (r: any): Platform => ({
  id: r.id,
  name: r.name,
  shortLabel: r.short_label,
  color: r.color as PlatformColor,
  sortOrder: r.sort_order,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

const COPY_COLUMNS = "id, edition_id, format, condition, has_box, has_manual, memo, created_at";
const UNIT_COLUMNS =
  "id, console_model_id, condition, has_box, has_manual, has_accessories, memo, created_at";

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
              `id, title, created_at, editions(id, work_id, platform_id, edition_name, jan, copies(${COPY_COLUMNS}))`,
            )
            .order("id")
            .range(from, to),
        ),
        fetchAll((from, to) =>
          client
            .from("console_models")
            .select(
              `id, platform_id, model_number, color_edition, jan, console_units(${UNIT_COLUMNS})`,
            )
            .order("id")
            .range(from, to),
        ),
        fetchAll((from, to) =>
          client.from("wishlist_items").select("edition_id").order("id").range(from, to),
        ),
      ]);
      for (const r of [platforms, works, models, wishlist]) check(r.error, loadFailed);
      return {
        platforms: (platforms.data ?? []).map(toPlatform),
        works: works.data.map(toWork),
        consoleModels: models.data.map(toModel),
        wishlistEditionIds: wishlist.data.map((r) => (r as { edition_id: string }).edition_id),
      };
    },
    updateWorkTitle: (workId, title) => update("works", workId, { title }),
    updateEdition: (editionId, input) => update("editions", editionId, toEditionRow(input)),
    addCopy: (editionId, input) => insert("copies", { edition_id: editionId, ...toCopyRow(input) }),
    updateCopy: (copyId, input) => update("copies", copyId, toCopyRow(input)),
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
    updateConsoleModel: (modelId, input) => update("console_models", modelId, toModelRow(input)),
    addConsoleUnit: (modelId, input) =>
      insert("console_units", { console_model_id: modelId, ...toUnitRow(input) }),
    updateConsoleUnit: (unitId, input) => update("console_units", unitId, toUnitRow(input)),
    deleteConsoleUnit: (unitId) => rpc("delete_console_unit", { p_unit_id: unitId }, deleteFailed),
  };
}
