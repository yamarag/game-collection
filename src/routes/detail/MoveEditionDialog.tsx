import { useId, useMemo, useState } from "react";
import { normalizeForSearch } from "@/collection/search";
import { compareTitles } from "@/collection/shelf";
import type { Work } from "@/collection/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSubmit } from "./useSubmit";

const MAX_CANDIDATES = 8;

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function MoveEditionDialog({
  open,
  onOpenChange,
  works,
  currentWorkId,
  leavesWork,
  leavesList = false,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  works: Work[];
  currentWorkId: string;
  // 移すと元の作品に版が残らないとき true
  leavesWork: boolean;
  // 作品は残るが、移す版が所持品のある最後の版で、作品が一覧から消えるとき true
  leavesList?: boolean;
  onMove: (targetWorkId: string | null) => Promise<void>;
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Work | null>(null);
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);

  const candidates = useMemo(() => {
    const q = normalizeForSearch(query);
    return works
      .filter(
        (w) =>
          w.id !== currentWorkId &&
          w.editions.some((e) => e.copies.length > 0) &&
          normalizeForSearch(w.title).includes(q),
      )
      .sort((x, y) => compareTitles(x.title, y.title))
      .slice(0, MAX_CANDIDATES);
  }, [works, currentWorkId, query]);
  // 検索で見えなくなった候補は、選んだままにしない
  const target = candidates.find((w) => w.id === selected?.id) ?? null;

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">別の作品へ移す</DialogTitle>
        </DialogHeader>
        <div className="grid gap-1.5">
          <label htmlFor={searchId} className="text-[13px] text-muted-foreground">
            移し先の作品
          </label>
          <Input
            id={searchId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="タイトルの一部を入れる"
            className="h-11 rounded-[10px] px-3 text-base md:text-base"
          />
          {candidates.length > 0 && (
            <ul className="mt-1 grid gap-1.5">
              {candidates.map((w) => (
                <li key={w.id}>
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={target?.id === w.id}
                    className="h-auto min-h-11 w-full justify-start rounded-[10px] px-3 py-2 text-left font-normal whitespace-normal aria-pressed:border-selection aria-pressed:bg-selection-soft aria-pressed:text-selection"
                    onClick={() => setSelected(w)}
                  >
                    {w.title}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {leavesWork
            ? "移すと、この作品は消えます。"
            : leavesList
              ? "所持品がなくなるので、この作品は一覧から消えます（購入予定には残ります）。"
              : "ほかの版はこの作品に残ります。"}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter className="mx-0 mb-0 flex-wrap border-0 bg-transparent p-0">
          <Button
            variant="outline"
            className="h-10 rounded-[10px] px-4 sm:mr-auto"
            disabled={pending}
            onClick={() => void submit(() => onMove(null), "移しました")}
          >
            新しい作品として独立させる
          </Button>
          <Button
            variant="outline"
            className="h-10 rounded-[10px] px-4"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            やめる
          </Button>
          <Button
            className="h-10 rounded-[10px] px-4"
            disabled={!target || pending}
            onClick={() => {
              if (target) void submit(() => onMove(target.id), "移しました");
            }}
          >
            移す
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
