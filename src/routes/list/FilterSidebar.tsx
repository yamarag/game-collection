import type { ReactNode } from "react";
import { ConditionMeter } from "@/components/collection/ConditionMeter";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CONDITIONS,
  EXTRAS,
  FORMATS,
  KINDS,
  type FacetCounts,
  type Filters,
} from "@/collection/filters";
import type { Platform } from "@/collection/types";
import { CONDITION_LABELS } from "@/lib/condition";
import { cn } from "@/lib/utils";
import { EXTRA_LABELS, FORMAT_LABELS, GROUP_TITLES, KIND_LABELS, type FilterGroup } from "./labels";

function Option({
  label,
  checked,
  count,
  onToggle,
  children,
}: {
  label: string;
  checked: boolean;
  count: number;
  onToggle: () => void;
  children?: ReactNode;
}) {
  // 0件でも消さずに薄く出す（配置がずれないように）
  const dim = count === 0 && !checked;
  return (
    <label className="grid min-h-9 cursor-pointer grid-cols-[20px_minmax(0,1fr)_3.2em] items-center gap-2.5 rounded-[10px] px-2 py-1 text-[15px] hover:bg-selection-soft">
      <Checkbox
        aria-label={label}
        checked={checked}
        onCheckedChange={onToggle}
        className="size-5 rounded-[6px] border-[1.5px] border-muted-foreground"
      />
      <span
        className={cn(
          "flex items-center gap-2 overflow-hidden whitespace-nowrap",
          checked && "font-medium text-selection",
          dim && "opacity-45",
        )}
      >
        {children ?? <span className="truncate">{label}</span>}
      </span>
      <span
        data-slot="facet-count"
        className={cn(
          "text-right text-[13px] text-muted-foreground tabular-nums",
          dim && "opacity-45",
        )}
      >
        {count}
      </span>
    </label>
  );
}

function Group({ group, children }: { group: FilterGroup; children: ReactNode }) {
  return (
    <section>
      <h2 className="mx-2 mt-[18px] mb-1.5 text-[13px] font-medium text-muted-foreground">
        {GROUP_TITLES[group]}
      </h2>
      {children}
    </section>
  );
}

export function FilterSidebar({
  platforms,
  counts,
  filters,
  onToggle,
}: {
  platforms: Platform[];
  counts: FacetCounts;
  filters: Filters;
  onToggle: (group: FilterGroup, value: string | number) => void;
}) {
  return (
    <div className="[&>section:first-child>h2]:mt-0">
      <Group group="kind">
        {KINDS.map((k) => (
          <Option
            key={k}
            label={KIND_LABELS[k]}
            checked={filters.kind.has(k)}
            count={counts.kind.get(k) ?? 0}
            onToggle={() => onToggle("kind", k)}
          />
        ))}
      </Group>
      <Group group="platform">
        {platforms.map((p) => (
          <Option
            key={p.id}
            label={p.name}
            checked={filters.platform.has(p.id)}
            count={counts.platform.get(p.id) ?? 0}
            onToggle={() => onToggle("platform", p.id)}
          >
            <PlatformBadge platform={p} />
            <span className="truncate">{p.name}</span>
          </Option>
        ))}
      </Group>
      <Group group="condition">
        {CONDITIONS.map((c) => (
          <Option
            key={c}
            label={`${c} ${CONDITION_LABELS[c]}`}
            checked={filters.condition.has(c)}
            count={counts.condition.get(c) ?? 0}
            onToggle={() => onToggle("condition", c)}
          >
            <ConditionMeter condition={c} labelClassName="text-[15px] text-inherit" />
          </Option>
        ))}
      </Group>
      <Group group="format">
        {FORMATS.map((f) => (
          <Option
            key={f}
            label={FORMAT_LABELS[f]}
            checked={filters.format.has(f)}
            count={counts.format.get(f) ?? 0}
            onToggle={() => onToggle("format", f)}
          />
        ))}
      </Group>
      <Group group="extras">
        {EXTRAS.map((e) => (
          <Option
            key={e}
            label={EXTRA_LABELS[e]}
            checked={filters.extras.has(e)}
            count={counts.extras.get(e) ?? 0}
            onToggle={() => onToggle("extras", e)}
          />
        ))}
      </Group>
    </div>
  );
}
