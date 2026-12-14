import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Choice = { value: string; label: string };

// 取り込み画面の選択欄。見出しは画面に出さず、読み上げ用の名前（label）だけを付けることもできる
export function ChoiceSelect({
  label,
  value,
  choices,
  placeholder = "選んでください",
  onChange,
  className,
}: {
  label: string;
  value: string | undefined;
  choices: Choice[];
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select value={value ?? ""} onValueChange={onChange}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "h-10 w-full rounded-[10px] px-3 text-[15px] data-[size=default]:h-10",
          className,
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {choices.map((c) => (
          <SelectItem key={c.value} value={c.value}>
            {c.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
