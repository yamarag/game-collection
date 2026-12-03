import type { Platform } from "@/collection/types";
import { cn } from "@/lib/utils";

export function CoverArt({
  title,
  platform,
  size = "shelf",
}: {
  title: string;
  platform: Platform;
  size?: "shelf" | "detail";
}) {
  return (
    <div
      style={{ background: `var(--pf-${platform.color})` }}
      className={cn(
        "relative aspect-[5/7] overflow-hidden rounded-[6px_10px_10px_6px] shadow-[0_10px_16px_-10px_rgba(29,34,48,0.16),inset_0_1px_0_rgba(255,255,255,0.25)]",
        "before:absolute before:inset-y-0 before:left-0 before:w-[9px] before:bg-black/[0.18] before:content-['']",
        "after:absolute after:inset-0 after:bg-[linear-gradient(160deg,rgba(255,255,255,0.28),rgba(255,255,255,0)_45%,rgba(0,0,0,0.18))] after:content-['']",
        size === "detail" ? "w-[180px] flex-none max-sm:w-[140px]" : "w-full",
      )}
    >
      <span className="absolute top-2.5 left-[18px] z-10 text-[13px] font-medium text-white/90">
        {platform.shortLabel}
      </span>
      <span className="absolute right-2.5 bottom-3 left-[18px] z-10 line-clamp-4 text-[15px] leading-[1.35] font-medium text-white">
        {title}
      </span>
    </div>
  );
}
