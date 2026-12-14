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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CoverPicker } from "@/routes/register/CoverPicker";
import { CopyFields, emptyCopyDraft, toCopyInput } from "./CopyDialog";
import { NO_RELAY, type CoverDraft } from "./imageEdits";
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
  | {
      mode: "edit";
      initial: Edition;
      image: {
        savedKey: string | null;
        savedUrl: string | undefined;
        // この版以外に画像のある版が、作品にあるか（購入予定にだけある版も数える）
        otherEditionHasImage: boolean;
        // この版の画像が、作品の代表画像になっているか
        isCover: boolean;
      };
      // 中継役があって、新しい画像を保存できるか
      canUpload: boolean;
      onSave: (
        edition: EditionInput,
        cover: CoverDraft,
        makeCover: boolean | null,
      ) => Promise<void>;
    }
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
  // パッケージ画像の下書き。保存済みの画像があれば、そのまま使う状態から始める
  const [cover, setCover] = useState<CoverDraft>(
    props.mode === "edit" && props.image.savedKey !== null ? { kind: "saved" } : null,
  );
  const [makeCover, setMakeCover] = useState(props.mode === "edit" ? props.image.isCover : false);
  const coverCheckId = useId();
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
      // 代表画像のチェックは、ほかの版に画像があり、保存後にこの版にも画像があるときだけ出す
      const showCheck = props.image.otherEditionHasImage && cover !== null;
      void submit(() => props.onSave(edition, cover, showCheck ? makeCover : null), "保存しました");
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
                className="h-11 w-full rounded-[10px] px-3 text-base data-[size=default]:h-11"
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
          {props.mode === "edit" && (
            <div className="grid gap-3">
              <CoverPicker
                value={cover !== null && cover.kind !== "saved" ? cover : null}
                onChange={setCover}
                candidateUrl={null}
                disabled={!props.canUpload}
                saved={
                  props.image.savedKey !== null
                    ? {
                        url: props.image.savedUrl,
                        selected: cover?.kind === "saved",
                        onSelect: () => setCover({ kind: "saved" }),
                      }
                    : undefined
                }
              />
              {!props.canUpload && <p className="text-sm text-muted-foreground">{NO_RELAY}</p>}
              {props.image.otherEditionHasImage && cover !== null && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={coverCheckId}
                    checked={makeCover}
                    disabled={!props.canUpload}
                    onCheckedChange={(v) => setMakeCover(v === true)}
                  />
                  <label htmlFor={coverCheckId} className="text-[15px]">
                    作品の代表画像にする
                  </label>
                </div>
              )}
            </div>
          )}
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
