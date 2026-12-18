import { useEffect, useState, type ReactNode } from "react";
import { SlidersHorizontal, XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// 下のタブ（AppShell、600px 未満）の高さは styles.css の --tab-bar-height。シートと幕はこの上までにして、タブと重ねない
const ABOVE_TABS = "bottom-[calc(var(--tab-bar-height)+env(safe-area-inset-bottom))]";

/**
 * 幅 600px 未満の一覧で、左メニューの代わりに出す「絞り込み」ボタンと下からのシート。
 * 中身（children）は左メニューと同じ部品で、チェックするとすぐ棚が変わる
 */
export function FilterSheet({
  activeCount,
  total,
  disabled = false,
  onClear,
  children,
}: {
  activeCount: number;
  total: number;
  disabled?: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  // 開いたまま画面が広くなったら（回転、ウィンドウを広げる）閉じる。広い画面には左メニューがある
  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 600px)");
    const onChange = (e: { matches: boolean }) => {
      if (e.matches) setOpen(false);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [open]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          aria-label={activeCount > 0 ? `絞り込み（${activeCount}件）` : "絞り込み"}
          className={cn(
            "h-11 flex-none gap-1.5 rounded-xl px-3 text-[15px] font-normal min-[600px]:hidden",
            activeCount > 0 &&
              "border-selection bg-selection-soft font-medium text-selection hover:bg-selection-soft hover:text-selection dark:border-selection dark:bg-selection-soft dark:hover:bg-selection-soft",
          )}
        >
          <SlidersHorizontal aria-hidden="true" className="size-[18px]" />
          絞り込み
          {activeCount > 0 && (
            <span
              aria-hidden="true"
              className="grid h-5 min-w-5 place-items-center rounded-full bg-selection px-1.5 text-xs text-primary-foreground tabular-nums"
            >
              {activeCount}
            </span>
          )}
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        {/* 幕とシートを、下のタブの上の端で切り取る入れ物に入れる。すべり出す途中もすべり下りる途中も、
            タブに重ならない。Portal はこの入れ物の動きが終わるまで外さないので、閉じる間はシートと
            同じ長さの、見た目の変わらない動き（styles.css の filter-sheet-hold）で残す */}
        <div
          className={cn(
            "fixed inset-x-0 top-0 z-50 overflow-hidden data-closed:motion-safe:animate-[filter-sheet-hold_200ms]",
            ABOVE_TABS,
          )}
          data-slot="filter-sheet-frame"
          data-state={open ? "open" : "closed"}
        >
          <DialogPrimitive.Overlay className="absolute inset-0 bg-black/10 duration-150 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="absolute inset-x-0 bottom-0 flex max-h-[calc(100%-64px)] flex-col rounded-t-[22px] border border-b-0 bg-popover text-popover-foreground shadow-[0_-6px_24px_rgb(0_0_0/0.12)] duration-200 outline-none data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom motion-reduce:animate-none"
          >
            <div aria-hidden="true" className="mx-auto mt-2 h-[5px] w-10 rounded-full bg-border" />
            <div className="flex items-center gap-2 border-b py-2 pr-3 pl-5">
              <DialogPrimitive.Title className="text-[17px] font-medium">
                絞り込み
              </DialogPrimitive.Title>
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={onClear}
                  className="ml-auto rounded-md px-1.5 py-1 text-sm text-muted-foreground underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  すべて外す
                </button>
              )}
              <DialogPrimitive.Close asChild>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label="閉じる"
                  className={cn(
                    "rounded-[10px] text-muted-foreground",
                    activeCount === 0 && "ml-auto",
                  )}
                >
                  <XIcon aria-hidden="true" className="size-5" />
                </Button>
              </DialogPrimitive.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-3">
              {children}
            </div>
            <div className="border-t px-4 pt-2.5 pb-3">
              <DialogPrimitive.Close asChild>
                <Button className="h-12 w-full rounded-xl text-base tabular-nums">
                  {total}作品を見る
                </Button>
              </DialogPrimitive.Close>
            </div>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
