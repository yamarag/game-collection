import { useId, useMemo, useState } from "react";
import type { ConsoleModelInput } from "@/collection/api";
import type { ConsoleModel, Platform } from "@/collection/types";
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
import { CoverPicker } from "@/routes/register/CoverPicker";
import { parseJan } from "./EditionDialog";
import { NO_RELAY, type CoverDraft } from "./imageEdits";
import { useSubmit } from "./useSubmit";

const INPUT = "h-11 rounded-[10px] px-3 text-base md:text-base";
const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function ConsoleModelDialog({
  open,
  onOpenChange,
  platforms,
  initial,
  image,
  canUpload,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platforms: Platform[];
  initial: ConsoleModel;
  image: { savedKey: string | null; savedUrl: string | undefined };
  // 中継役があって、新しい画像を保存できるか
  canUpload: boolean;
  onSave: (input: ConsoleModelInput, cover: CoverDraft) => Promise<void>;
}) {
  const platformLabelId = useId();
  const numberId = useId();
  const colorId = useId();
  const janId = useId();
  const [platformId, setPlatformId] = useState(initial.platformId);
  const [modelNumber, setModelNumber] = useState(initial.modelNumber ?? "");
  const [colorEdition, setColorEdition] = useState(initial.colorEdition ?? "");
  const [janText, setJanText] = useState(initial.jan ?? "");
  const [cover, setCover] = useState<CoverDraft>(
    image.savedKey !== null ? { kind: "saved" } : null,
  );
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const sorted = useMemo(
    () => [...platforms].sort((a, b) => a.sortOrder - b.sortOrder),
    [platforms],
  );
  const jan = parseJan(janText);

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">機種の情報を直す</DialogTitle>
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
            <label htmlFor={numberId} className="text-[13px] text-muted-foreground">
              型番
            </label>
            <Input
              id={numberId}
              value={modelNumber}
              onChange={(e) => setModelNumber(e.target.value)}
              className={INPUT}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={colorId} className="text-[13px] text-muted-foreground">
              色・エディション
            </label>
            <Input
              id={colorId}
              value={colorEdition}
              onChange={(e) => setColorEdition(e.target.value)}
              placeholder="ホワイト、限定モデルなど（なくてもよい）"
              className={INPUT}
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
              className={INPUT}
            />
            {!jan.ok && (
              <p id={`${janId}-error`} className="text-sm text-destructive">
                {jan.message}
              </p>
            )}
          </div>
          <div className="grid gap-3">
            <CoverPicker
              value={cover !== null && cover.kind !== "saved" ? cover : null}
              onChange={setCover}
              candidateUrl={null}
              disabled={!canUpload}
              saved={
                image.savedKey !== null
                  ? {
                      url: image.savedUrl,
                      selected: cover?.kind === "saved",
                      onSelect: () => setCover({ kind: "saved" }),
                    }
                  : undefined
              }
            />
            {!canUpload && <p className="text-sm text-muted-foreground">{NO_RELAY}</p>}
          </div>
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
          <Button
            className="h-10 rounded-[10px] px-4"
            disabled={platformId === "" || !jan.ok || pending}
            onClick={() => {
              if (!jan.ok) return;
              void submit(
                () =>
                  onSave(
                    {
                      platformId,
                      modelNumber: orNull(modelNumber),
                      colorEdition: orNull(colorEdition),
                      jan: jan.jan,
                    },
                    cover,
                  ),
                "保存しました",
              );
            }}
          >
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
