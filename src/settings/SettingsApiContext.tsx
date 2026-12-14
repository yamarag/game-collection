/* eslint-disable react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く */
import { createContext, useContext, type ReactNode } from "react";
import {
  queryOptions,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import type { Collection } from "@/collection/types";
import type { PlatformInput, SettingsApi } from "./api";
import { orDefaultSourcePriority, type SourceId } from "./sources";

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

// 取得元の優先順（登録で候補を探す順）の問い合わせ。設定画面と登録画面で同じキャッシュを使うので、
// 設定画面で並べ替えると（保存で画面を先に並べ替えるときも）、登録画面で探す順にそのまま効く
export function sourcePriorityQuery(api: SettingsApi, userId: string | undefined) {
  return queryOptions({
    queryKey: sourcePriorityKey(userId),
    queryFn: () => api.fetchSourcePriority(),
  });
}

// 取得元の優先順を読む（設定画面・登録画面の共通）。設定画面の保存中は読み直さない。
// 保存は画面を先に並べ替える（キャッシュを書き換える）ので、保存前の順を読み直すと上書きしてしまうため。
// 保存が終わると、保存の onSettled で古くした問い合わせを、ここで止めていた画面が読み直す
function useSourcePriorityQuery(enabled: boolean, staleTime?: number) {
  const api = useSettingsApi();
  const { session } = useAuth();
  const userId = session?.user.id;
  const saving = useIsMutating({ mutationKey: SAVE_SOURCE_PRIORITY }) > 0;
  return useQuery({
    ...sourcePriorityQuery(api, userId),
    enabled: enabled && Boolean(userId) && !saving,
    // 渡されたときだけ指定する（undefined を渡すと QueryClient の既定値を消すため）
    ...(staleTime === undefined ? {} : { staleTime }),
  });
}

// 設定画面の取得元の優先順
export function useSourcePriority() {
  return useSourcePriorityQuery(true);
}

// 登録画面・取り込みで候補を探す順を決める。
// - 設定画面の保存がまだ終わっていなければ、画面で並べ替えた順（キャッシュ）を使う。読み直すと保存前の順になるため
// - そうでなければ読む。maxAge より新しいキャッシュがあればそれを使い、読み込み中なら読み終わるのを待つ
// - 読めなかったら初期の順
export function resolveSourcePriority(
  queryClient: QueryClient,
  api: SettingsApi,
  userId: string | undefined,
  maxAge: number,
): Promise<SourceId[]> {
  const query = sourcePriorityQuery(api, userId);
  const pending = queryClient.getQueryData(query.queryKey);
  if (pending && queryClient.isMutating({ mutationKey: SAVE_SOURCE_PRIORITY }) > 0) {
    return Promise.resolve(pending);
  }
  return orDefaultSourcePriority(queryClient.fetchQuery({ ...query, staleTime: maxAge }));
}

// 登録画面で候補を探す順。開くたびに読み直し、探すときは resolveSourcePriority で決める。
// 設定画面の保存中は読み直さず、終わったら読み直す（useSourcePriorityQuery）
export function useSearchSourcePriority(enabled: boolean): () => Promise<SourceId[]> {
  const api = useSettingsApi();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;
  useSourcePriorityQuery(enabled, 0);
  return () => resolveSourcePriority(queryClient, api, userId, 60_000);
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

const PLATFORM_MUTATIONS = ["settings", "platforms"];

// 機種の追加・編集・並べ替え。3つとも1つずつ順に送る（並べ替えの保存中に追加が先に確定すると、
// 並べ替えの ID がそろわず拒否されるため）。所持品の読み直しは最後の1つが終わってからにし、
// まだ送っていない並べ替えを画面から消さない。読み直すと一覧のバッジや絞り込みにもすぐ効く
export function usePlatformMutations() {
  const api = useSettingsApi();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const collectionKey = ["collection", session?.user.id];
  const common = {
    mutationKey: PLATFORM_MUTATIONS,
    scope: { id: "platforms" },
    onSettled: () => refetchWhenLast(queryClient, PLATFORM_MUTATIONS, ["collection"]),
  };

  const add = useMutation({
    ...common,
    mutationFn: ({ input, sortOrder }: { input: PlatformInput; sortOrder: number }) =>
      api.addPlatform(input, sortOrder),
  });
  const update = useMutation({
    ...common,
    mutationFn: ({ id, input }: { id: string; input: PlatformInput }) =>
      api.updatePlatform(id, input),
  });
  // 画面を先に並べ替える（最後に動かした順が残る）
  const reorder = useMutation({
    ...common,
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
  });
  return { add, update, reorder };
}
