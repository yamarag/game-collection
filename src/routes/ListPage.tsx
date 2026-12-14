import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useLocation, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { useCollection } from "@/collection/CollectionApiContext";
import {
  activeFilterCount,
  emptyFilters,
  facetCounts,
  matchesFilters,
  type Filters,
} from "@/collection/filters";
import { parseListParams, toListParams } from "@/collection/listParams";
import { sortShelfItems, toShelfItems, type ListSort } from "@/collection/shelf";
import type { Platform } from "@/collection/types";
import { useImageUrls } from "@/images/useImageUrls";
import { ActiveFilters } from "./list/ActiveFilters";
import { FilterSheet } from "./list/FilterSheet";
import { FilterSidebar } from "./list/FilterSidebar";
import type { FilterGroup } from "./list/labels";
import { ListToolbar } from "./list/ListToolbar";
import { Shelf, ShelfSkeleton } from "./list/Shelf";

const NO_PLATFORMS: Platform[] = [];

export default function ListPage() {
  const query = useCollection();
  const collection = query.data;
  const platforms = collection?.platforms ?? NO_PLATFORMS;
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  const parse = useCallback(
    (p: URLSearchParams) =>
      parseListParams(
        p,
        // 読み込み前は機種の一覧がまだないので、URL の機種をそのまま残す（入力で消さないため）
        collection
          ? new Set(platforms.map((pf) => pf.id))
          : new Set((p.get("platform") ?? "").split(",").filter((id) => id !== "")),
      ),
    [collection, platforms],
  );
  const { filters, sort } = useMemo(() => parse(params), [parse, params]);

  // URL の更新は画面に遅れて届く（React Router が遷移として描き直す）。続けて操作しても
  // 前の操作を消さないよう、最後に書いたクエリを手元に持ち、それを元に次を作る
  const latestParams = useRef(params);
  useLayoutEffect(() => {
    latestParams.current = params;
  }, [params]);
  const update = (
    change: (current: { filters: Filters; sort: ListSort }) => {
      filters: Filters;
      sort: ListSort;
    },
  ) => {
    const next = change(parse(latestParams.current));
    const nextParams = toListParams(next.filters, next.sort);
    latestParams.current = nextParams;
    setParams(nextParams, { replace: true });
  };
  const setFilters = (change: (current: Filters) => Filters) =>
    update((c) => ({ ...c, filters: change(c.filters) }));

  const toggle = (group: FilterGroup, value: string | number) =>
    setFilters((current) => {
      const set = new Set<string | number>(current[group]);
      if (set.has(value)) set.delete(value);
      else set.add(value);
      return { ...current, [group]: set } as Filters;
    });

  const items = useMemo(() => (collection ? toShelfItems(collection) : []), [collection]);
  const visible = useMemo(
    () =>
      sortShelfItems(
        items.filter((i) => matchesFilters(i, filters)),
        sort,
      ),
    [items, filters, sort],
  );
  const counts = useMemo(() => facetCounts(items, filters), [items, filters]);
  // 絞り込みを変えるたびに頼み直さないよう、持っているもの全部の画像の URL をまとめて得る
  const imageUrls = useImageUrls(useMemo(() => items.map((i) => i.imageKey), [items]));
  const platformById = useMemo(() => new Map(platforms.map((p) => [p.id, p])), [platforms]);
  const sidebarPlatforms = useMemo(
    () =>
      [...counts.platform.keys()]
        .flatMap((id) => platformById.get(id) ?? [])
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [counts, platformById],
  );

  // 条件だけを外し、探す欄の文字は残す（棚の上の列と、シートの「すべて外す」）
  const clearFilters = () => setFilters((current) => ({ ...emptyFilters(), q: current.q }));
  const sidebar = collection && (
    <FilterSidebar
      platforms={sidebarPlatforms}
      counts={counts}
      filters={filters}
      onToggle={toggle}
    />
  );

  return (
    <div className="grid min-h-[calc(100vh-57px)] grid-cols-[288px_minmax(0,1fr)] max-[600px]:grid-cols-1">
      <aside
        aria-label="絞り込み"
        className="border-r bg-sidebar px-3.5 pt-[18px] pb-10 max-[600px]:hidden"
      >
        {sidebar}
      </aside>
      <div className="min-w-0 px-[max(3vw,16px)] pt-[18px] pb-15">
        <ListToolbar
          q={filters.q}
          onQueryChange={(q) => setFilters((current) => ({ ...current, q }))}
          sort={sort}
          onSortChange={(s) => update((c) => ({ ...c, sort: s }))}
          total={collection ? visible.length : null}
          filterButton={
            <FilterSheet
              activeCount={activeFilterCount(filters)}
              total={visible.length}
              disabled={!collection}
              onClear={clearFilters}
            >
              {sidebar}
            </FilterSheet>
          }
        />
        <ActiveFilters
          pending={!collection}
          filters={filters}
          platforms={sidebarPlatforms}
          onRemove={toggle}
          onClear={clearFilters}
        />
        {collection ? (
          <Shelf
            items={visible}
            platformById={platformById}
            listSearch={location.search}
            imageUrls={imageUrls}
          />
        ) : query.isError ? (
          <div className="py-15 text-center">
            <p className="text-muted-foreground">読み込めませんでした</p>
            <Button variant="outline" className="mt-4" onClick={() => void query.refetch()}>
              もう一度読み込む
            </Button>
          </div>
        ) : (
          <ShelfSkeleton />
        )}
      </div>
    </div>
  );
}
