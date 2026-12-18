// テストのルーター。アプリと同じ設定（遷移を使わない）で描く（イシュー #16）
import { MemoryRouter, type MemoryRouterProps } from "react-router";
import { routerOptions } from "@/lib/routerOptions";

export function TestRouter(props: Omit<MemoryRouterProps, "useTransitions">) {
  return <MemoryRouter {...props} {...routerOptions} />;
}
