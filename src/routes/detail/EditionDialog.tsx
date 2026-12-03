/* eslint-disable react-refresh/only-export-components -- JANの判定は、画面を作らずに試せるよう同じファイルから出す */
import { useId, useMemo, useState } from "react";
import type { CopyInput, EditionInput } from "@/collection/api";
import type { Edition, Platform } from "@/collection/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CopyFields, emptyCopyDraft, toCopyInput } from "./CopyDialog";
import { useSubmit } from "./useSubmit";

const JAN_MESSAGE = "JANは8桁か13桁の数字で入れてください";

// 前後の空白を除き、空なら null。入っているなら8桁か13桁の数字だけ
export function parseJan(
  text: string,
): { ok: true; jan: string | null } | { ok: false; message: string } {
  const jan = text.trim();
  if (jan === "") return { ok: true, jan: null };
  if (/^(\d{8}|\d{13})$/.test(jan)) return { ok: true, jan };
  return { ok: false, message: JAN_MESSAGE };
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platforms: Platform[];
} & (
  | { mode: "edit"; initial: Edition; onSave: (edition: EditionInput) => Promise<void> }
  | {
      mode: "add";
      initial?: undefined;
      onSave: (edition: EditionInput, copy: CopyInput) => Promise<void>;
    }
);

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function EditionDialog(props: Props) {
  const { open, onOpenChange, platforms, mode, initial } = props;
  const platformLabelId = useId();
  const nameId = useId();
  const janId = useId();
  const [platformId, setPlatformId] = useState(initial?.platformId ?? "");
  const [name, setName] = useState(initial?.editionName ?? "");
  const [janText, setJanText] = useState(initial?.jan ?? "");
  const [copy, setCopy] = useState(emptyCopyDraft);
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const sorted = useMemo(
    () => [...platforms].sort((a, b) => a.sortOrder - b.sortOrder),
    [platforms],
  );

  const jan = parseJan(janText);
  const copyInput = toCopyInput(copy);
  const ready = platformId !== "" && jan.ok && (mode === "edit" || copyInput !== null);

  const save = () => {
    if (!ready || !jan.ok) return;
    const edition: EditionInput = {
      platformId,
      editionName: name.trim() === "" ? null : name.trim(),
      jan: jan.jan,
    };
    if (props.mode === "edit") {
      void submit(() => props.onSave(edition), "保存しました");
    } else if (copyInput) {
      void submit(() => props.onSave(edition, copyInput), "追加しました");
    }
  };

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">
            {mode === "add" ? "別の機種の版を追加" : "版を直す"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <span id={platformLabelId} className="text-[13px] text-muted-foreground">
              機種
            </span>
            <Select value={platformId} onValueChange={setPlatformId}>
              <SelectTrigger
                aria-labelledby={platformLabelId}
                className="h-11 w-full rounded-[10px] px-3 text-base"
              >
                <SelectValue placeholder="機種を選んでください" />
              </SelectTrigger>
              <SelectContent>
                {sorted.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={nameId} className="text-[13px] text-muted-foreground">
              版の名前
            </label>
            <Input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="通常版、限定版など（なくてもよい）"
              className="h-11 rounded-[10px] px-3 text-base md:text-base"
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={janId} className="text-[13px] text-muted-foreground">
              JAN
            </label>
            <Input
              id={janId}
              inputMode="numeric"
              value={janText}
              onChange={(e) => setJanText(e.target.value)}
              aria-invalid={!jan.ok}
              aria-describedby={jan.ok ? undefined : `${janId}-error`}
              className="h-11 rounded-[10px] px-3 text-base md:text-base"
            />
            {!jan.ok && (
              <p id={`${janId}-error`} className="text-sm text-destructive">
                {jan.message}
              </p>
            )}
          </div>
          {mode === "add" && (
            <div className="grid gap-3 border-t pt-4">
              <p className="text-[15px] font-medium">1本目</p>
              <CopyFields value={copy} onChange={setCopy} />
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter className="mx-0 mb-0 border-0 bg-transparent p-0">
          <Button
            variant="outline"
            className="h-10 rounded-[10px] px-4"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            やめる
          </Button>
          <Button className="h-10 rounded-[10px] px-4" disabled={!ready || pending} onClick={save}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
