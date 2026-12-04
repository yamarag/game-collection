/* eslint-disable react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く */
import { createContext, useContext, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import type { Collection } from "@/collection/types";
import type { PlatformInput, SettingsApi } from "./api";
import type { SourceId } from "./sources";

const SettingsApiContext = createContext<SettingsApi | null>(null);

export function SettingsApiProvider({ api, children }: { api: SettingsApi; children: ReactNode }) {
  return <SettingsApiContext.Provider value={api}>{children}</SettingsApiContext.Provider>;
}

export function useSettingsApi(): SettingsApi {
  const api = useContext(SettingsApiContext);
  if (!api) throw new Error("useSettingsApi は SettingsApiProvider の中で使ってください");
  return api;
}

const sourcePriorityKey = (userId: string | undefined) => ["settings", "sourcePriority", userId];

// 取得元の優先順（登録で候補を探す順）。P4 の登録画面もこれで読む
export function useSourcePriority() {
  const api = useSettingsApi();
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: sourcePriorityKey(userId),
    queryFn: () => api.fetchSourcePriority(),
    enabled: Boolean(userId),
  });
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 同じ種類の保存がまだ残っていなければ取り直す。途中で取り直すと、まだ送っていない並べ替えが画面から消えるため
export function refetchWhenLast(
  queryClient: QueryClient,
  mutationKey: readonly unknown[],
  queryKey: readonly unknown[],
) {
  if (queryClient.isMutating({ mutationKey }) <= 1) {
    return queryClient.invalidateQueries({ queryKey });
  }
}

const SAVE_SOURCE_PRIORITY = ["settings", "saveSourcePriority"];

// 取得元の優先順の保存。画面を先に並べ替え、保存は1つずつ順に送る（最後に動かした順が残る）
export function useSaveSourcePriority() {
  const api = useSettingsApi();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const queryKey = sourcePriorityKey(session?.user.id);
  return useMutation({
    mutationKey: SAVE_SOURCE_PRIORITY,
    scope: { id: "source-priority" },
    mutationFn: (order: SourceId[]) => api.saveSourcePriority(order),
    onMutate: async (order) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, order);
    },
    onError: (e) => {
      toast.error(errorText(e));
    },
    onSettled: () => refetchWhenLast(queryClient, SAVE_SOURCE_PRIORITY, queryKey),
  });
}

const REORDER_PLATFORMS = ["settings", "reorderPlatforms"];

// 機種の追加・編集・並べ替え。どれも終わったら所持品を読み直し、一覧のバッジや絞り込みにすぐ効かせる
export function usePlatformMutations() {
  const api = useSettingsApi();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const collectionKey = ["collection", session?.user.id];
  const refetchCollection = () => queryClient.invalidateQueries({ queryKey: ["collection"] });

  const add = useMutation({
    mutationFn: ({ input, sortOrder }: { input: PlatformInput; sortOrder: number }) =>
      api.addPlatform(input, sortOrder),
    onSettled: refetchCollection,
  });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: PlatformInput }) =>
      api.updatePlatform(id, input),
    onSettled: refetchCollection,
  });
  // 画面を先に並べ替え、保存は1つずつ順に送る（最後に動かした順が残る）
  const reorder = useMutation({
    mutationKey: REORDER_PLATFORMS,
    scope: { id: "platform-order" },
    mutationFn: (ids: string[]) => api.reorderPlatforms(ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: collectionKey });
      queryClient.setQueryData<Collection>(collectionKey, (old) =>
        old
          ? {
              ...old,
              platforms: old.platforms.map((p) => ({ ...p, sortOrder: ids.indexOf(p.id) + 1 })),
            }
          : old,
      );
    },
    onError: (e) => {
      toast.error(errorText(e));
    },
    onSettled: () => refetchWhenLast(queryClient, REORDER_PLATFORMS, ["collection"]),
  });
  return { add, update, reorder };
}
