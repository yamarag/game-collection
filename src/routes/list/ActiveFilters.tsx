import { CONDITIONS, EXTRAS, FORMATS, KINDS, type Filters } from "@/collection/filters";
import type { Platform } from "@/collection/types";
import { CONDITION_LABELS } from "@/lib/condition";
import { EXTRA_LABELS, FORMAT_LABELS, GROUP_TITLES, KIND_LABELS, type FilterGroup } from "./labels";

type Chip = { group: FilterGroup; value: string | number; label: string };

function chipsOf(filters: Filters, platforms: Platform[]): Chip[] {
  return [
    ...KINDS.filter((k) => filters.kind.has(k)).map((k) => ({
      group: "kind" as const,
      value: k,
      label: KIND_LABELS[k],
    })),
    ...platforms
      .filter((p) => filters.platform.has(p.id))
      .map((p) => ({ group: "platform" as const, value: p.id, label: p.name })),
    ...CONDITIONS.filter((c) => filters.condition.has(c)).map((c) => ({
      group: "condition" as const,
      value: c,
      label: `${c} ${CONDITION_LABELS[c]}`,
    })),
    ...FORMATS.filter((f) => filters.format.has(f)).map((f) => ({
      group: "format" as const,
      value: f,
      label: FORMAT_LABELS[f],
    })),
    ...EXTRAS.filter((e) => filters.extras.has(e)).map((e) => ({
      group: "extras" as const,
      value: e,
      label: EXTRA_LABELS[e],
    })),
  ];
}

export function ActiveFilters({
  filters,
  platforms,
  onRemove,
  onClear,
  pending = false,
}: {
  filters: Filters;
  platforms: Platform[];
  onRemove: (group: FilterGroup, value: string | number) => void;
  onClear: () => void;
  pending?: boolean;
}) {
  const chips = chipsOf(filters, platforms);
  return (
    // 高さを固定して、条件が増えても減っても棚の位置が動かないようにする
    <div className="mt-2.5 mb-1.5 flex h-11 items-center gap-2 overflow-x-auto whitespace-nowrap">
      {pending ? null : chips.length === 0 ? (
        <span className="text-sm text-muted-foreground">
          {/* 600px 未満には左メニューがなく、「絞り込み」ボタンで開く */}
          <span className="max-[600px]:hidden">
            左の条件で絞り込めます。ひらがな・カタカナ、全角・半角は区別しません
          </span>
          <span className="hidden max-[600px]:inline">
            「絞り込み」で条件をえらべます。ひらがな・カタカナ、全角・半角は区別しません
          </span>
        </span>
      ) : (
        <>
          {chips.map((chip) => (
            <button
              key={`${chip.group}:${chip.value}`}
              type="button"
              aria-label={`${chip.label}を外す`}
              onClick={() => onRemove(chip.group, chip.value)}
              className="group/chip inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-selection-soft pr-1.5 pl-3 text-sm text-selection outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {GROUP_TITLES[chip.group]}：{chip.label}
              <span
                aria-hidden="true"
                className="grid size-[22px] place-items-center rounded-full group-hover/chip:bg-background"
              >
                ×
              </span>
            </button>
          ))}
          {chips.length >= 2 && (
            <button
              type="button"
              onClick={onClear}
              className="flex-none rounded-md px-1.5 py-1 text-sm text-muted-foreground underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              すべて外す
            </button>
          )}
        </>
      )}
    </div>
  );
}
