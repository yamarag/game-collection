import { useState } from "react";
import { cn } from "@/lib/utils";

// 取得元の画像。表示だけなのでそのまま出し、参照元は送らない。なければ・読めなければ空の枠
export function CandidateImage({ url, className }: { url: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className={cn(
        "relative aspect-[5/7] flex-none overflow-hidden rounded-[4px_8px_8px_4px] bg-muted",
        className,
      )}
    >
      {url && !failed ? (
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-[11px] text-muted-foreground">
          画像なし
        </span>
      )}
    </div>
  );
}
