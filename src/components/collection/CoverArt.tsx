import { useState } from "react";
import type { Platform } from "@/collection/types";
import { cn } from "@/lib/utils";

const FRAME =
  "relative aspect-[5/7] overflow-hidden rounded-[6px_10px_10px_6px] shadow-[0_10px_16px_-10px_rgba(29,34,48,0.16),inset_0_1px_0_rgba(255,255,255,0.25)]";

export function CoverArt({
  title,
  platform,
  size = "shelf",
  imageUrl,
  className,
}: {
  title: string;
  platform: Platform;
  /** mini は検索の結果や購入予定の行に添える小さな表紙（代わりの表示にタイトルを出さない） */
  size?: "shelf" | "detail" | "mini";
  /** 保存したパッケージ画像。なければ・読めなければ機種の色の表紙 */
  imageUrl?: string;
  /** 幅を変えるときに使う（mini の既定は 44px） */
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const width = cn(
    size === "detail"
      ? "w-[180px] flex-none max-sm:w-[140px]"
      : size === "mini"
        ? "w-11 flex-none rounded-[3px_6px_6px_3px]"
        : "w-full",
    className,
  );
  const mini = size === "mini";

  if (imageUrl && failedUrl !== imageUrl) {
    // タイトルは隣（棚の名前、詳細の見出し）に出ているので、画像は飾りとして読み上げない
    return (
      <div className={cn(FRAME, "bg-muted", width)}>
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      style={{ background: `var(--pf-${platform.color})` }}
      className={cn(
        FRAME,
        "before:absolute before:inset-y-0 before:left-0 before:bg-black/[0.18] before:content-['']",
        mini ? "before:w-[4px]" : "before:w-[9px]",
        "after:absolute after:inset-0 after:bg-[linear-gradient(160deg,rgba(255,255,255,0.28),rgba(255,255,255,0)_45%,rgba(0,0,0,0.18))] after:content-['']",
        width,
      )}
    >
      {mini ? (
        <span className="absolute top-1 right-0.5 left-[7px] z-10 truncate text-[10px] font-medium text-white/90">
          {platform.shortLabel}
        </span>
      ) : (
        <>
          <span className="absolute top-2.5 left-[18px] z-10 text-[13px] font-medium text-white/90">
            {platform.shortLabel}
          </span>
          <span className="absolute right-2.5 bottom-3 left-[18px] z-10 line-clamp-4 text-[15px] leading-[1.35] font-medium text-white">
            {title}
          </span>
        </>
      )}
    </div>
  );
}
