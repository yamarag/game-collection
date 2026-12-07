import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { cn } from "@/lib/utils";

// 画面上部のメニュー
const MENU = [
  { to: "/", label: "一覧", end: true },
  { to: "/register", label: "登録", end: false },
  { to: "/settings", label: "設定", end: false },
  // 取り込みは PC 向けの画面なので、幅の狭い画面（iPhone）のメニューには出さない
  { to: "/import", label: "取り込み", end: false, wideOnly: true },
];

export function AppShell({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-4 border-b px-6 py-3 max-[600px]:px-4">
        <h1 className="text-2xl font-medium max-[600px]:text-xl">コレクション</h1>
        <nav aria-label="メニュー" className="ml-auto flex gap-1">
          {MENU.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  item.wideOnly && "max-[600px]:hidden",
                  "rounded-[10px] px-3.5 py-2 text-[15px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  isActive
                    ? "bg-selection-soft text-selection"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
