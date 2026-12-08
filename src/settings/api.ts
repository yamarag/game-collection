import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformColor } from "../collection/types";
import { normalizeSourcePriority, type SourceId } from "./sources";

export type PlatformInput = { name: string; shortLabel: string; color: PlatformColor };

export interface SettingsApi {
  /** user_settings.source_priority を normalizeSourcePriority で整えて返す。行がなければ初期の順 */
  fetchSourcePriority(): Promise<SourceId[]>;
  saveSourcePriority(order: SourceId[]): Promise<void>;
  addPlatform(input: PlatformInput, sortOrder: number): Promise<string>;
  updatePlatform(id: string, input: PlatformInput): Promise<void>;
  reorderPlatforms(ids: string[]): Promise<void>;
}

type DbError = { message: string; code?: string } | null;

export const DUPLICATE_NAME = "同じ名前の機種がすでにあります";
const notFound =
  "対象が見つかりません。ほかの画面で変わった可能性があります。読み込み直してください。";
const saveFailed = "保存できませんでした";
const loadFailed = "読み込めませんでした";

// Supabase のエラーを日本語の Error にして投げる
function check(error: DbError, prefix: string): void {
  if (!error) return;
  if (error.code === "23505") throw new Error(DUPLICATE_NAME);
  if (error.code === "P0002") throw new Error(notFound);
  throw new Error(`${prefix}：${error.message}`);
}

const toPlatformRow = (i: PlatformInput) => ({
  name: i.name.trim(),
  short_label: i.shortLabel.trim(),
  color: i.color,
});

export function createSettingsApi(client: SupabaseClient): SettingsApi {
  return {
    async fetchSourcePriority() {
      const { data, error } = await client
        .from("user_settings")
        .select("source_priority")
        .maybeSingle();
      check(error, loadFailed);
      return normalizeSourcePriority(data?.source_priority);
    },
    async saveSourcePriority(order) {
      // 行がなければ作る（owner_id は既定の auth.uid()）
      const { error } = await client
        .from("user_settings")
        .upsert({ source_priority: order }, { onConflict: "owner_id" });
      check(error, saveFailed);
    },
    async addPlatform(input, sortOrder) {
      const { data, error } = await client
        .from("platforms")
        .insert({ ...toPlatformRow(input), sort_order: sortOrder })
        .select("id")
        .single();
      check(error, saveFailed);
      return (data as { id: string }).id;
    },
    async updatePlatform(id, input) {
      const { data, error } = await client
        .from("platforms")
        .update(toPlatformRow(input))
        .eq("id", id)
        .select("id");
      check(error, saveFailed);
      // 行レベルセキュリティや削除済みで0行しか当たらないときも、エラーにならず成功に見えてしまう
      if (!data || data.length === 0) throw new Error(notFound);
    },
    async reorderPlatforms(ids) {
      const { error } = await client.rpc("reorder_platforms", { p_ids: ids });
      check(error, saveFailed);
    },
  };
}
