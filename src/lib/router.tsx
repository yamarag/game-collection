import type { ReactNode } from "react";
import { BrowserRouter } from "react-router";

/**
 * ルーターは URL の変化を遷移（startTransition）にせず、すぐ描き直す。遷移にすると、書いた URL が
 * 描き直しまで useSearchParams() に届かず、すばやく続けて操作すると前の操作が消えるため（イシュー #16）。
 * 詳しくは docs/superpowers/specs/2026-12-18-game-collection-url-state-design.md
 */
export const routerOptions = { useTransitions: false } as const;

export function AppRouter({ children }: { children: ReactNode }) {
  return <BrowserRouter {...routerOptions}>{children}</BrowserRouter>;
}
