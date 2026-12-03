import { CONDITION_LABELS, type Condition } from "@/lib/condition";

const DOTS: Condition[] = [1, 2, 3, 4, 5];

export function ConditionMeter({ condition }: { condition: Condition }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="inline-flex flex-none gap-[3px]">
        {DOTS.map((n) => (
          <i
            key={n}
            className={`size-[7px] rounded-full ${n <= condition ? "bg-foreground" : "bg-border"}`}
          />
        ))}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {condition} {CONDITION_LABELS[condition]}
      </span>
    </span>
  );
}
