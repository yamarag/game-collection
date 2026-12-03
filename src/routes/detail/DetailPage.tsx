/* eslint-disable react-refresh/only-export-components -- 一覧へ戻る条件の読み取りとボタンの見た目は、詳細の画面で共有するので一緒に置く */
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { Link, type To } from "react-router";
import { Button } from "@/components/ui/button";

export const ACTION = "h-10 rounded-[10px] px-4 font-normal";

// 一覧から来たときの条件（"?platform=…" など）。なければ条件なしの一覧へ戻る
export function readListSearch(state: unknown): string {
  const s = (state as { listSearch?: unknown } | null)?.listSearch;
  return typeof s === "string" && s.startsWith("?") ? s : "";
}

export function DetailPage({ backTo, children }: { backTo: To; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[980px] px-[max(3vw,16px)] pt-[18px] pb-20">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1 rounded-md py-2 text-[15px] text-selection outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        一覧へ戻る（条件はそのまま）
      </Link>
      {children}
    </div>
  );
}

// データがまだ届いていないときの、読み込み中の骨組みと読み込み失敗の表示
export function DetailLoading({ isError, onRetry }: { isError: boolean; onRetry: () => void }) {
  return isError ? (
    <div className="py-15 text-center">
      <p className="text-muted-foreground">読み込めませんでした</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        もう一度読み込む
      </Button>
    </div>
  ) : (
    <div aria-busy="true" aria-label="読み込み中" className="mt-2.5 flex gap-7">
      <div className="aspect-[5/7] w-[180px] animate-pulse rounded-[6px_10px_10px_6px] bg-muted motion-reduce:animate-none max-[760px]:w-[140px]" />
    </div>
  );
}

export function DetailNotFound() {
  return <p className="py-15 text-center text-muted-foreground">見つかりませんでした</p>;
}
