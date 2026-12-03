/* eslint-disable react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く */
import { createContext, useContext, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import type { CollectionApi } from "./api";

const CollectionApiContext = createContext<CollectionApi | null>(null);

export function CollectionApiProvider({
  api,
  children,
}: {
  api: CollectionApi;
  children: ReactNode;
}) {
  return <CollectionApiContext.Provider value={api}>{children}</CollectionApiContext.Provider>;
}

export function useCollectionApi(): CollectionApi {
  const api = useContext(CollectionApiContext);
  if (!api) throw new Error("useCollectionApi は CollectionApiProvider の中で使ってください");
  return api;
}

export function useCollection() {
  const api = useCollectionApi();
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: ["collection", userId],
    queryFn: () => api.fetchCollection(),
    enabled: Boolean(userId),
  });
}

export function useCollectionMutation<A, R>(fn: (api: CollectionApi, args: A) => Promise<R>) {
  const api = useCollectionApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => fn(api, args),
    // 失敗しても、ほかの画面で変わっているかもしれないので取り直す
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["collection"] }),
  });
}
