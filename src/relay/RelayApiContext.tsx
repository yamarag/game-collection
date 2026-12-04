/* eslint-disable react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く */
import { createContext, useContext, type ReactNode } from "react";
import type { RelayApi } from "./client";

// 中継役の URL が設定されていないときは null（取得元での検索と画像は使えない）
const RelayApiContext = createContext<RelayApi | null>(null);

export function RelayApiProvider({ api, children }: { api: RelayApi | null; children: ReactNode }) {
  return <RelayApiContext.Provider value={api}>{children}</RelayApiContext.Provider>;
}

export function useRelayApi(): RelayApi | null {
  return useContext(RelayApiContext);
}
