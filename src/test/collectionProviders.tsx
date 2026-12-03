import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import type { Collection } from "@/collection/types";

const empty: Collection = { platforms: [], works: [], consoleModels: [], wishlistEditionIds: [] };

// 一覧などのデータを読む画面を描くテスト用。空のコレクションを返す偽の API を渡す
export function TestCollectionProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [api] = useState(
    () => ({ fetchCollection: vi.fn(async () => empty) }) as unknown as CollectionApi,
  );
  return (
    <QueryClientProvider client={queryClient}>
      <CollectionApiProvider api={api}>{children}</CollectionApiProvider>
    </QueryClientProvider>
  );
}
