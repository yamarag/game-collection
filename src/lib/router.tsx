import type { ReactNode } from "react";
import { BrowserRouter } from "react-router";
import { routerOptions } from "./routerOptions";

// アプリのルーター。設定は routerOptions.ts（遷移を使わない。イシュー #16）
export function AppRouter({ children }: { children: ReactNode }) {
  return <BrowserRouter {...routerOptions}>{children}</BrowserRouter>;
}
