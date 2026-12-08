import { useState } from "react";
import type { Candidate } from "../../../relay/src/api-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CandidateChoice } from "@/import/plan";
import { SOURCE_LABELS } from "@/register/labels";
import { cn } from "@/lib/utils";
import { CandidateImage } from "../register/CandidateImage";

const OPTION =
  "flex cursor-pointer items-center gap-3 rounded-[12px] border px-3 py-2.5 has-[:checked]:border-selection has-[:checked]:bg-selection-soft has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50";

// 1行の候補を選ぶ。候補を使わずに CSV の内容で登録する・飛ばすも選べる
export function CandidateDialog({
  open,
  rowNumber,
  csvTitle,
  candidates,
  choice,
  onDecide,
  onClose,
}: {
  open: boolean;
  rowNumber: number;
  csvTitle: string;
  candidates: Candidate[];
  choice: CandidateChoice;
  onDecide: (choice: Exclude<CandidateChoice, null>) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<CandidateChoice>(choice);
  const name = `candidate-${rowNumber}`;
  const radio = (value: Exclude<CandidateChoice, null>) => ({
    type: "radio" as const,
    name,
    className: "sr-only",
    checked: selected === value,
    onChange: () => setSelected(value),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[520px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">{rowNumber}行目の候補</DialogTitle>
          <DialogDescription>CSV のタイトル：{csvTitle}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="登録する内容" className="grid gap-2">
          {candidates.map((c, i) => (
            <label key={`${c.source}:${c.sourceRef}`} className={OPTION}>
              <input {...radio(i)} />
              <CandidateImage url={c.imageUrl} className="w-[44px]" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-[15px] leading-[1.4]">{c.title}</span>
                <span className="mt-1 flex flex-wrap gap-x-2.5 text-xs text-muted-foreground">
                  <span>{SOURCE_LABELS[c.source]}</span>
                  {(c.platformName ?? c.rawPlatform) && (
                    <span>{c.platformName ?? c.rawPlatform}</span>
                  )}
                  {c.jan && <span className="tabular-nums">{c.jan}</span>}
                </span>
              </span>
            </label>
          ))}
          <label className={cn(OPTION, "min-h-12")}>
            <input {...radio("csv")} />
            候補を使わない（CSV の内容で登録）
          </label>
          <label className={cn(OPTION, "min-h-12")}>
            <input {...radio("skip")} />
            この行は取り込まない
          </label>
        </div>
        <DialogFooter className="mx-0 mb-0 flex-wrap border-0 bg-transparent p-0">
          <Button variant="outline" className="h-11 rounded-[10px] px-5" onClick={onClose}>
            やめる
          </Button>
          <Button
            className="h-11 rounded-[10px] px-5"
            disabled={selected === null}
            onClick={() => {
              if (selected !== null) onDecide(selected);
            }}
          >
            決める
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
