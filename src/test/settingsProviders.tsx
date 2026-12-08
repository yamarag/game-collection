/* eslint-disable react-refresh/only-export-components -- テスト用の補助なので、部品と関数を一緒に置く */
import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import type { Collection } from "@/collection/types";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { Toaster } from "@/components/ui/sonner";
import type { SettingsApi } from "@/settings/api";
import { SettingsApiProvider } from "@/settings/SettingsApiContext";
import type { SourceId } from "@/settings/sources";
import { createFakeClient, fakeSession } from "./fakeSupabase";

// 呼ばれた順に、手で解決・失敗させられる Promise
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// 保存した値を覚えておき、次の読み込みでそれを返す偽の SettingsApi
export function fakeSettingsApi(initial: SourceId[] = ["rakuten", "yahoo", "igdb"]) {
  const state = { sourcePriority: initial };
  const api = {
    fetchSourcePriority: vi.fn(async () => [...state.sourcePriority]),
    saveSourcePriority: vi.fn(async (order: SourceId[]) => {
      state.sourcePriority = [...order];
    }),
    addPlatform: vi.fn<SettingsApi["addPlatform"]>(async () => "new-id"),
    updatePlatform: vi.fn<SettingsApi["updatePlatform"]>(async () => {}),
    reorderPlatforms: vi.fn<SettingsApi["reorderPlatforms"]>(async () => {}),
  } satisfies SettingsApi;
  return { api, state };
}

// 一覧の読み込みを、覚えた値で返す偽の CollectionApi
export function fakeCollectionApi(collection: Collection) {
  const state = { collection };
  const api = {
    fetchCollection: vi.fn(async () => structuredClone(state.collection)),
  } as unknown as CollectionApi;
  return { api, state };
}

const empty: Collection = { platforms: [], works: [], consoleModels: [], wishlistEditionIds: [] };

// 設定画面を描くテスト用。ログイン済みの偽のセッションと、偽の API を渡す
export function SettingsProviders({
  settingsApi,
  collectionApi,
  relay = null,
  children,
}: {
  settingsApi: SettingsApi;
  collectionApi?: CollectionApi;
  /** 中継役。渡さなければ null（URL が設定されていないとき） */
  relay?: RelayApi | null;
  children: ReactNode;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // 画面に戻ったときの問い合わせ直しは、アプリ（createQueryClient）と同じく止めておく
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  );
  const [client] = useState(() => createFakeClient(fakeSession()).client);
  const [fallback] = useState(() => fakeCollectionApi(empty).api);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={client}>
        <CollectionApiProvider api={collectionApi ?? fallback}>
          <RelayApiProvider api={relay}>
            <SettingsApiProvider api={settingsApi}>
              <MemoryRouter>{children}</MemoryRouter>
            </SettingsApiProvider>
          </RelayApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
      <Toaster />
    </QueryClientProvider>
  );
}
