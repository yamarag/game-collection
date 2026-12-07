// 登録と購入予定の追加の入力の段で使う部品
import { useId, type ReactNode } from "react";
import type { Platform } from "@/collection/types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const FIELD = "h-11 rounded-[10px] px-3 text-base md:text-base";

export function TextField({
  label,
  value,
  onChange,
  error,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  placeholder?: string;
  inputMode?: "numeric";
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={FIELD}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function PlatformField({
  platforms,
  value,
  onChange,
}: {
  platforms: Platform[];
  value: string;
  onChange: (id: string) => void;
}) {
  const labelId = useId();
  return (
    <div className="grid gap-1.5">
      <span id={labelId} className="text-[13px] text-muted-foreground">
        機種
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-labelledby={labelId}
          className="h-11 w-full rounded-[10px] px-3 text-base data-[size=default]:h-11"
        >
          <SelectValue placeholder="機種を選んでください" />
        </SelectTrigger>
        <SelectContent>
          {platforms.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-4">
      <h4 className="text-[15px] font-medium">{title}</h4>
      {children}
    </section>
  );
}

export type TargetOption = { key: string; label: string; disabled?: boolean };

/** 登録先のラジオの枠。value が null なら、まだ選んでいない */
export function TargetChoice({
  options,
  value,
  onChange,
  note,
}: {
  options: TargetOption[];
  value: string | null;
  onChange: (key: string) => void;
  note?: ReactNode;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-[13px] text-muted-foreground">登録先</legend>
      {options.map((option) => (
        <label
          key={option.key}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-[15px] has-checked:border-selection has-checked:bg-selection-soft has-disabled:cursor-not-allowed has-disabled:opacity-55 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name="registration-target"
            value={option.key}
            checked={value === option.key}
            disabled={option.disabled}
            onChange={() => onChange(option.key)}
            className="size-4 accent-[var(--selection)]"
          />
          {option.label}
        </label>
      ))}
      {note}
    </fieldset>
  );
}
