import type { Condition } from "@/lib/condition";
import { normalizeForSearch } from "./search";
import type { FilterUnit, ShelfItem } from "./shelf";

export type Kind = "soft" | "console";
export type Format = "package" | "download";
export type Extra = "box" | "manual";

export type Filters = {
  kind: Set<Kind>;
  platform: Set<string>;
  condition: Set<Condition>;
  format: Set<Format>;
  extras: Set<Extra>;
  q: string;
};

export const KINDS: readonly Kind[] = ["soft", "console"];
export const CONDITIONS: readonly Condition[] = [5, 4, 3, 2, 1];
export const FORMATS: readonly Format[] = ["package", "download"];
export const EXTRAS: readonly Extra[] = ["box", "manual"];

export function emptyFilters(): Filters {
  return {
    kind: new Set(),
    platform: new Set(),
    condition: new Set(),
    format: new Set(),
    extras: new Set(),
    q: "",
  };
}

/** 選んでいる条件の数（検索の文字は数えない）。棚の上の条件の列と同じ数になる */
export function activeFilterCount(filters: Filters): number {
  return (
    filters.kind.size +
    filters.platform.size +
    filters.condition.size +
    filters.format.size +
    filters.extras.size
  );
}

function unitMatches(unit: FilterUnit, f: Filters): boolean {
  if (f.platform.size > 0 && !f.platform.has(unit.platformId)) return false;
  if (f.condition.size > 0 && (unit.condition === null || !f.condition.has(unit.condition)))
    return false;
  if (f.format.size > 0 && !f.format.has(unit.format)) return false;
  if (f.extras.size > 0) {
    const ok =
      (f.extras.has("box") && unit.hasBox === true) ||
      (f.extras.has("manual") && unit.hasManual === true);
    if (!ok) return false;
  }
  return true;
}

export function matchesFilters(item: ShelfItem, filters: Filters): boolean {
  if (filters.kind.size > 0 && !filters.kind.has(item.kind)) return false;
  const q = normalizeForSearch(filters.q);
  if (q !== "" && !normalizeForSearch(item.title).includes(q)) return false;
  return item.units.some((u) => unitMatches(u, filters));
}

export type FacetCounts = {
  kind: Map<Kind, number>;
  platform: Map<string, number>;
  condition: Map<Condition, number>;
  format: Map<Format, number>;
  extras: Map<Extra, number>;
};

export function facetCounts(items: ShelfItem[], filters: Filters): FacetCounts {
  const count = <K extends keyof Omit<Filters, "q">, V>(group: K, values: readonly V[]) => {
    const map = new Map<V, number>();
    for (const value of values) {
      const f = { ...filters, [group]: new Set([value]) } as Filters;
      map.set(value, items.filter((i) => matchesFilters(i, f)).length);
    }
    return map;
  };
  const platformIds = [...new Set(items.flatMap((i) => i.platformIds))];
  const platformsInFilter = [...filters.platform].filter((p) => !platformIds.includes(p));
  return {
    kind: count("kind", KINDS),
    platform: count("platform", [...platformIds, ...platformsInFilter]),
    condition: count("condition", CONDITIONS),
    format: count("format", FORMATS),
    extras: count("extras", EXTRAS),
  };
}
