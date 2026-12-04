import type { ReactNode } from "react";
import { SettingsIcon } from "lucide-react";
import { Link, useLocation } from "react-router";
import { cn } from "@/lib/utils";

// 画面の切り替え。/settings 以外（一覧・詳細）では「一覧」を選んだ表示にする
const NAV = [
  { to: "/", label: "一覧", icon: null, match: (path: string) => !path.startsWith("/settings") },
  {
    to: "/settings",
    label: "設定",
    icon: SettingsIcon,
    match: (path: string) => path.startsWith("/settings"),
  },
];

export function AppShell({ children }: { children?: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center gap-6 border-b px-6 py-3 max-[600px]:px-4 max-[600px]:py-2.5">
        <h1 className="text-2xl font-medium">コレクション</h1>
        <nav aria-label="画面" className="flex gap-1">
          {NAV.map(({ to, label, icon: Icon, match }) => {
            const current = match(pathname);
            return (
              <Link
                key={to}
                to={to}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3.5 text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  current && "bg-selection-soft font-medium text-selection",
                )}
              >
                {Icon && <Icon aria-hidden="true" className="size-4" />}
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
