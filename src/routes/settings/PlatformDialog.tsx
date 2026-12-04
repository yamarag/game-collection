import { useId, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, InfoIcon } from "lucide-react";
import type { Platform, PlatformColor } from "@/collection/types";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useSubmit } from "@/routes/detail/useSubmit";
import type { PlatformInput } from "@/settings/api";
import { PLATFORM_COLORS } from "@/settings/platformColors";
import {
  labelLength,
  SHORT_LABEL_MAX,
  shouldWarnRename,
  validatePlatformInput,
} from "@/settings/platformForm";

const INPUT = "h-11 rounded-[10px] px-3 text-base md:text-base";

// 機種の追加と編集。開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function PlatformDialog({
  mode,
  platform,
  platforms,
  open,
  onOpenChange,
  onSubmit,
}: {
  mode: "add" | "edit";
  platform?: Platform;
  platforms: Platform[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: PlatformInput) => Promise<void>;
}) {
  const nameId = useId();
  const labelId = useId();
  const colorLabelId = useId();
  const [name, setName] = useState(platform?.name ?? "");
  const [shortLabel, setShortLabel] = useState(platform?.shortLabel ?? "");
  const [color, setColor] = useState<PlatformColor>(platform?.color ?? "gray");
  // 欄を触るか保存を押すまでは、空のエラーを出さない
  const [touched, setTouched] = useState({ name: false, shortLabel: false });
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);

  const input: PlatformInput = { name, shortLabel, color };
  const others = platforms.filter((p) => p.id !== platform?.id);
  const errors = validatePlatformInput(input, others);
  const nameError = touched.name ? errors.name : undefined;
  const labelError = touched.shortLabel ? errors.shortLabel : undefined;
  const warn = mode === "edit" && platform && shouldWarnRename(platform.name, name);
  const colorLabel = PLATFORM_COLORS.find((c) => c.color === color)?.label;
  const preview: Platform = {
    id: "preview",
    name: name.trim() || "機種の名前",
    shortLabel: shortLabel.trim() || "略称",
    color,
    sortOrder: 0,
  };

  const save = () => {
    setTouched({ name: true, shortLabel: true });
    if (errors.name || errors.shortLabel) return;
    void submit(() => onSubmit(input), mode === "add" ? "追加しました" : "保存しました");
  };

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <DialogHeader>
          <DialogTitle className="text-[19px]">
            {mode === "add" ? "機種を追加" : "機種を編集"}
          </DialogTitle>
        </DialogHeader>
        <form
          id={`${nameId}-form`}
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid gap-1.5">
            <label htmlFor={nameId} className="text-[13px] text-muted-foreground">
              名前
            </label>
            <Input
              id={nameId}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setTouched((t) => ({ ...t, name: true }));
              }}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? `${nameId}-error` : undefined}
              className={INPUT}
            />
            {nameError && (
              <p id={`${nameId}-error`} className="text-sm text-destructive">
                {nameError}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={labelId} className="text-[13px] text-muted-foreground">
              略称（一覧のバッジに出ます）
            </label>
            <Input
              id={labelId}
              value={shortLabel}
              onChange={(e) => {
                setShortLabel(e.target.value);
                setTouched((t) => ({ ...t, shortLabel: true }));
              }}
              aria-invalid={Boolean(labelError)}
              aria-describedby={`${labelId}-hint${labelError ? ` ${labelId}-error` : ""}`}
              className={INPUT}
            />
            <div
              id={`${labelId}-hint`}
              className="flex justify-between text-[13px] text-muted-foreground"
            >
              <span>{SHORT_LABEL_MAX}文字まで</span>
              <span className="tabular-nums">
                {labelLength(shortLabel)} / {SHORT_LABEL_MAX}
              </span>
            </div>
            {labelError && (
              <p id={`${labelId}-error`} className="text-sm text-destructive">
                {labelError}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <span id={colorLabelId} className="text-[13px] text-muted-foreground">
              色
            </span>
            <ColorPicker labelledBy={colorLabelId} value={color} onChange={setColor} />
            <span data-testid="color-name" className="text-[13px] text-muted-foreground">
              {colorLabel}
            </span>
          </div>
          <div
            data-testid="platform-preview"
            className="flex min-w-0 items-center gap-2.5 rounded-xl bg-muted p-3 text-sm"
          >
            <span className="flex-none text-muted-foreground">表示の見本</span>
            <PlatformBadge platform={preview} />
            <span className="truncate">{preview.name}</span>
          </div>
          {warn && (
            <div
              role="note"
              className="flex gap-2.5 rounded-xl bg-selection-soft px-3.5 py-3 text-sm leading-relaxed"
            >
              <InfoIcon
                aria-hidden="true"
                className="mt-0.5 size-[18px] flex-none text-selection"
              />
              <span>
                「{platform.name}
                」は、取得元が返す機種名と自動で対応づけている名前です。変えると、登録のときにこの機種が自動では選ばれず、手で選ぶことになります。
              </span>
            </div>
          )}
          {mode === "add" && (
            <p className="text-[13px] text-muted-foreground">
              追加した機種は、いちばん下に入ります。
            </p>
          )}
        </form>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter className="mx-0 mb-0 border-0 bg-transparent p-0">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-[10px] px-4"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            キャンセル
          </Button>
          <Button
            type="submit"
            form={`${nameId}-form`}
            className="h-10 rounded-[10px] px-4"
            disabled={pending}
          >
            {mode === "add" ? "追加" : "保存"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// 9色から1つを選ぶ。矢印キーで選び直せる（選んだ色だけが Tab で止まる）
function ColorPicker({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string;
  value: PlatformColor;
  onChange: (color: PlatformColor) => void;
}) {
  const refs = useRef(new Map<PlatformColor, HTMLButtonElement>());
  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = PLATFORM_COLORS[(index + step + PLATFORM_COLORS.length) % PLATFORM_COLORS.length];
    onChange(next.color);
    refs.current.get(next.color)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="grid grid-cols-9 gap-1.5 max-[400px]:gap-1"
    >
      {PLATFORM_COLORS.map(({ color, label }, index) => {
        const checked = color === value;
        return (
          <button
            key={color}
            ref={(el) => {
              if (el) refs.current.set(color, el);
              else refs.current.delete(color);
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={label}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(color)}
            onKeyDown={(e) => onKeyDown(e, index)}
            style={{ background: `var(--pf-${color})` }}
            className={cn(
              "grid aspect-square max-w-11 place-items-center rounded-[10px] text-white outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              checked && "outline-3 outline-offset-2 outline-selection",
            )}
          >
            {checked && <CheckIcon aria-hidden="true" className="size-4" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );
}
