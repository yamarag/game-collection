import type { ReactNode } from "react";
import { NavLink } from "react-router";
import {
  Bookmark,
  FileUp,
  LayoutGrid,
  ScanBarcode,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type MenuItem = { to: string; label: string; end: boolean; icon: LucideIcon };

const LIST: MenuItem = { to: "/", label: "一覧", end: true, icon: LayoutGrid };
const SEARCH: MenuItem = { to: "/search", label: "検索", end: false, icon: Search };
// /wishlist/new も「購入予定」が選ばれる（end を付けない）
const WISHLIST: MenuItem = { to: "/wishlist", label: "購入予定", end: false, icon: Bookmark };
const REGISTER: MenuItem = { to: "/register", label: "登録", end: false, icon: ScanBarcode };
const SETTINGS: MenuItem = { to: "/settings", label: "設定", end: false, icon: Settings };
const IMPORT: MenuItem = { to: "/import", label: "取り込み", end: false, icon: FileUp };

// 画面上部のメニュー（600px 以上）。取り込みは PC 向けの画面なので、下のタブには入れない
const MENU = [LIST, SEARCH, WISHLIST, REGISTER, SETTINGS, IMPORT];
// 下のタブ（600px 未満）。片手で届くよう、よく使う検索を左に置く
const TABS = [SEARCH, WISHLIST, REGISTER, LIST, SETTINGS];

export function AppShell({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-4 border-b px-6 py-3 max-[600px]:px-4">
        <h1 className="text-2xl font-medium max-[600px]:text-xl">コレクション</h1>
        <nav aria-label="メニュー" className="ml-auto flex gap-1 max-[600px]:hidden">
          {MENU.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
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
      <main className="max-[600px]:pb-[calc(var(--tab-bar-height)+env(safe-area-inset-bottom))]">
        {children}
      </main>
      <nav
        aria-label="タブ"
        // 高さは styles.css の --tab-bar-height（上の枠線を含む）。タブはその中いっぱいに広がる。
        // 一覧の絞り込みのシートを開いている間（Radix が body を押せなくする）も、タブは押せる。
        // 押すとシートが閉じ、そのままそのタブに移る（#74）
        className="pointer-events-auto fixed inset-x-0 bottom-0 z-40 hidden h-[calc(var(--tab-bar-height)+env(safe-area-inset-bottom))] border-t bg-background pb-[env(safe-area-inset-bottom)] max-[600px]:flex"
      >
        {TABS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                isActive ? "text-selection" : "text-muted-foreground",
              )
            }
          >
            <item.icon aria-hidden="true" className="size-[22px]" />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
