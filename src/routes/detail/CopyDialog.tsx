/* eslint-disable react-refresh/only-export-components -- 入力欄と下書きの型・変換は、版を追加するダイアログでも使うので一緒に置く */
import { useId, useState, type ReactNode } from "react";
import type { CopyInput } from "@/collection/api";
import type { Copy, Photo } from "@/collection/types";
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
import type { ImageUrls } from "@/images/useImageUrls";
import { CONDITION_LABELS, type Condition } from "@/lib/condition";
import { PhotoPicker } from "@/routes/register/PhotoPicker";
import { FORMAT_LABELS } from "@/routes/list/labels";
import { NO_RELAY, PHOTO_MAX, type PhotoEdit } from "./imageEdits";
import { useSubmit } from "./useSubmit";

// 入力中の1本。ダウンロードに切り替えても、状態と付属は戻したときのために持っておく
export type CopyDraft = {
  format: "package" | "download";
  condition: Condition | null;
  hasBox: boolean;
  hasManual: boolean;
  memo: string;
};

export const emptyCopyDraft = (): CopyDraft => ({
  format: "package",
  condition: null,
  hasBox: false,
  hasManual: false,
  memo: "",
});

export const copyDraftFrom = (copy: Copy): CopyDraft => ({
  format: copy.format,
  condition: copy.condition,
  hasBox: copy.hasBox ?? false,
  hasManual: copy.hasManual ?? false,
  memo: copy.memo,
});

// パッケージで状態が未選択なら、まだ保存できないので null
export function toCopyInput(draft: CopyDraft): CopyInput | null {
  if (draft.format === "download") return { format: "download", memo: draft.memo };
  if (draft.condition === null) return null;
  return {
    format: "package",
    condition: draft.condition,
    hasBox: draft.hasBox,
    hasManual: draft.hasManual,
    memo: draft.memo,
  };
}

export const CONDITIONS: Condition[] = [5, 4, 3, 2, 1];
export const CHOICE =
  "h-auto border border-border bg-background font-normal hover:bg-selection-soft data-[state=on]:border-selection data-[state=on]:bg-selection-soft data-[state=on]:text-selection aria-pressed:border-selection aria-pressed:bg-selection-soft aria-pressed:text-selection disabled:opacity-40";

export function Field({
  label,
  children,
}: {
  label: string;
  children: (labelId: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <span id={id} className="text-[13px] text-muted-foreground">
        {label}
      </span>
      {children(id)}
    </div>
  );
}

export function CopyFields({
  value,
  onChange,
}: {
  value: CopyDraft;
  onChange: (draft: CopyDraft) => void;
}) {
  const memoId = useId();
  const isPackage = value.format === "package";
  return (
    <div className="grid gap-4">
      <Field label="形態">
        {(labelId) => (
          <ToggleGroup
            aria-labelledby={labelId}
            type="single"
            value={value.format}
            onValueChange={(v) => {
              if (v === "package" || v === "download") onChange({ ...value, format: v });
            }}
            spacing={2}
            className="w-full"
          >
            {(["package", "download"] as const).map((f) => (
              <ToggleGroupItem
                key={f}
                value={f}
                className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
              >
                {FORMAT_LABELS[f]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      </Field>
      <Field label={isPackage ? "状態" : "状態（ダウンロード版にはありません）"}>
        {(labelId) => (
          <ToggleGroup
            aria-labelledby={labelId}
            type="single"
            value={isPackage && value.condition !== null ? String(value.condition) : ""}
            onValueChange={(v) => {
              if (v) onChange({ ...value, condition: Number(v) as Condition });
            }}
            disabled={!isPackage}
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
            <Toggle
              pressed={isPackage && value.hasBox}
              onPressedChange={(hasBox) => onChange({ ...value, hasBox })}
              disabled={!isPackage}
              className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
            >
              箱あり
            </Toggle>
            <Toggle
              pressed={isPackage && value.hasManual}
              onPressedChange={(hasManual) => onChange({ ...value, hasManual })}
              disabled={!isPackage}
              className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
            >
              説明書あり
            </Toggle>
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

type CopyDialogProps = { open: boolean; onOpenChange: (open: boolean) => void } & (
  | { mode: "add"; onSave: (input: CopyInput) => Promise<void> }
  | {
      mode: "edit";
      initial: Copy;
      photos: Photo[];
      photoUrls: ImageUrls;
      // 中継役があって、新しい写真を保存できるか
      canUpload: boolean;
      onSave: (input: CopyInput, edit: PhotoEdit) => Promise<void>;
    }
);

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function CopyDialog(props: CopyDialogProps) {
  const { open, onOpenChange } = props;
  const initial = props.mode === "edit" ? props.initial : undefined;
  const [draft, setDraft] = useState(() => (initial ? copyDraftFrom(initial) : emptyCopyDraft()));
  // 写真の下書き。ダウンロード版に切り替えても消さず、パッケージ版に戻したら元の並びに戻る
  const [keptIds, setKeptIds] = useState(() =>
    props.mode === "edit" ? props.photos.map((p) => p.id) : [],
  );
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const input = toCopyInput(draft);

  const photoSection = (() => {
    if (props.mode !== "edit") return null;
    const kept = props.photos.filter((p) => keptIds.includes(p.id));
    // 写真が外れる警告は、中継役がなくても出す
    const downloading = draft.format === "download";
    const reason =
      downloading && kept.length > 0
        ? "保存すると写真はすべて外れます"
        : !props.canUpload
          ? NO_RELAY
          : downloading
            ? "ダウンロード版には写真を付けられません"
            : null;
    return (
      <PhotoPicker
        value={newFiles}
        onChange={setNewFiles}
        max={PHOTO_MAX}
        disabledReason={reason}
        saved={kept.map((p) => ({ id: p.id, url: props.photoUrls.get(p.imageKey)?.thumb }))}
        onRemoveSaved={(id) => setKeptIds((ids) => ids.filter((i) => i !== id))}
      />
    );
  })();

  const save = () => {
    if (!input) return;
    if (props.mode === "add") {
      const { onSave } = props;
      void submit(() => onSave(input), "追加しました");
      return;
    }
    const { onSave, photos } = props;
    const edit: PhotoEdit = {
      removeIds: photos.map((p) => p.id).filter((id) => !keptIds.includes(id)),
      addFiles: newFiles,
    };
    void submit(() => onSave(input, edit), "保存しました");
  };

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">
            {props.mode === "add" ? "もう1本追加" : "この1本を編集"}
          </DialogTitle>
        </DialogHeader>
        <CopyFields value={draft} onChange={setDraft} />
        {photoSection}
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
          <Button className="h-10 rounded-[10px] px-4" disabled={!input || pending} onClick={save}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
