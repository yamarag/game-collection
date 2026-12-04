/* eslint-disable react-refresh/only-export-components -- 入力欄と下書きの型・変換は、登録の画面でも使うので一緒に置く */
import { useId, useState } from "react";
import type { UnitInput } from "@/collection/api";
import type { ConsoleUnit } from "@/collection/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CONDITION_LABELS, type Condition } from "@/lib/condition";
import { CHOICE, CONDITIONS, Field } from "./CopyDialog";
import { useSubmit } from "./useSubmit";

// 入力中の1台。状態が未選択ならまだ保存できない
export type UnitDraft = {
  condition: Condition | null;
  hasBox: boolean;
  hasManual: boolean;
  hasAccessories: boolean;
  memo: string;
};

export const emptyUnitDraft = (): UnitDraft => toDraft();

const toDraft = (unit?: ConsoleUnit): UnitDraft => ({
  condition: unit?.condition ?? null,
  hasBox: unit?.hasBox ?? false,
  hasManual: unit?.hasManual ?? false,
  hasAccessories: unit?.hasAccessories ?? false,
  memo: unit?.memo ?? "",
});

export function toUnitInput(draft: UnitDraft): UnitInput | null {
  const { condition } = draft;
  return condition === null ? null : { ...draft, condition };
}

export function UnitFields({
  value,
  onChange,
}: {
  value: UnitDraft;
  onChange: (draft: UnitDraft) => void;
}) {
  const memoId = useId();
  const { condition } = value;

  const toggle = (key: "hasBox" | "hasManual" | "hasAccessories", label: string) => (
    <Toggle
      pressed={value[key]}
      onPressedChange={(v) => onChange({ ...value, [key]: v })}
      className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
    >
      {label}
    </Toggle>
  );

  return (
    <div className="grid gap-4">
      <Field label="状態">
        {(labelId) => (
          <ToggleGroup
            aria-labelledby={labelId}
            type="single"
            value={condition === null ? "" : String(condition)}
            onValueChange={(v) => {
              if (v) onChange({ ...value, condition: Number(v) as Condition });
            }}
            spacing={1.5}
            className="grid w-full grid-cols-5 items-stretch"
          >
            {CONDITIONS.map((n) => (
              <ToggleGroupItem
                key={n}
                value={String(n)}
                aria-label={`${n} ${CONDITION_LABELS[n]}`}
                className={`min-h-13 flex-col gap-0 rounded-[10px] px-0.5 py-2 text-[13px] leading-[1.3] whitespace-normal ${CHOICE}`}
              >
                <span className="tabular-nums">{n}</span>
                <span>{CONDITION_LABELS[n]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </Field>
      <Field label="付属">
        {(labelId) => (
          <div role="group" aria-labelledby={labelId} className="flex gap-2">
            {toggle("hasBox", "箱あり")}
            {toggle("hasManual", "説明書あり")}
            {toggle("hasAccessories", "付属品あり")}
          </div>
        )}
      </Field>
      <div className="grid gap-1.5">
        <label htmlFor={memoId} className="text-[13px] text-muted-foreground">
          メモ
        </label>
        <Textarea
          id={memoId}
          rows={2}
          value={value.memo}
          onChange={(e) => onChange({ ...value, memo: e.target.value })}
          className="rounded-[10px] px-3 py-2.5 text-base md:text-base"
        />
      </div>
    </div>
  );
}

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function UnitDialog({
  open,
  onOpenChange,
  mode,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "add" | "edit";
  initial?: ConsoleUnit;
  onSave: (input: UnitInput) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => toDraft(initial));
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const input = toUnitInput(draft);

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">
            {mode === "add" ? "もう1台追加" : "この1台を編集"}
          </DialogTitle>
        </DialogHeader>
        <UnitFields value={draft} onChange={setDraft} />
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
          <Button
            className="h-10 rounded-[10px] px-4"
            disabled={input === null || pending}
            onClick={() => {
              if (input === null) return;
              void submit(() => onSave(input), mode === "add" ? "追加しました" : "保存しました");
            }}
          >
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
