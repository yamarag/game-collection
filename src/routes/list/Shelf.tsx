import { Link } from "react-router";
import { CoverArt } from "@/components/collection/CoverArt";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import type { ShelfItem } from "@/collection/shelf";
import type { Platform } from "@/collection/types";
import type { ImageUrls } from "@/images/useImageUrls";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-[22px] gap-y-7 pt-2.5";

export function Shelf({
  items,
  platformById,
  listSearch,
  imageUrls,
}: {
  items: ShelfItem[];
  platformById: ReadonlyMap<string, Platform>;
  listSearch: string;
  imageUrls: ImageUrls;
}) {
  if (items.length === 0) {
    return <p className="py-15 text-center text-muted-foreground">条件に合うものはありません</p>;
  }
  return (
    <ul aria-label="棚" className={GRID}>
      {items.map((item) => {
        const platforms = item.platformIds.flatMap((id) => platformById.get(id) ?? []);
        const cover = platforms[0];
        return (
          <li key={`${item.kind}:${item.id}`}>
            <Link
              to={item.kind === "soft" ? `/works/${item.id}` : `/consoles/${item.id}`}
              state={{ listSearch }}
              className="group block rounded-[10px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {cover && (
                <div className="transition-transform duration-150 group-hover:-translate-y-[3px] motion-reduce:transition-none">
                  <CoverArt
                    title={item.title}
                    platform={cover}
                    imageUrl={item.imageKey ? imageUrls.get(item.imageKey)?.thumb : undefined}
                  />
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-1">
                {platforms.map((p) => (
                  <PlatformBadge key={p.id} platform={p} />
                ))}
                <span className="ml-0.5 text-xs text-muted-foreground tabular-nums">
                  {item.count}
                  {item.kind === "console" ? "台" : "本"}
                </span>
              </div>
              <div data-slot="shelf-title" className="mt-1 line-clamp-2 text-sm leading-[1.4]">
                {item.title}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ShelfSkeleton() {
  return (
    <div aria-busy="true" aria-label="読み込み中" className={GRID}>
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i}>
          <div className="aspect-[5/7] animate-pulse rounded-[6px_10px_10px_6px] bg-muted motion-reduce:animate-none" />
          <div className="mt-2.5 h-5 w-16 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
          <div className="mt-1 h-[19.6px] w-4/5 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}
