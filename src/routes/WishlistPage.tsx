import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useCollection } from "@/collection/CollectionApiContext";
import type { Platform } from "@/collection/types";
import { CoverArt } from "@/components/collection/CoverArt";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import { useImageUrls } from "@/images/useImageUrls";
import { cn } from "@/lib/utils";
import { wishlistEntries, wishlistPlatformCounts, type WishlistEntry } from "@/wishlist/entries";
import { WishlistItemDialog } from "./wishlist/WishlistItemDialog";

const NO_PLATFORMS: Platform[] = [];

function AddButton() {
  return (
    <Button asChild variant="outline" className="h-10 rounded-[10px] px-4">
      <Link to="/wishlist/new">追加</Link>
    </Button>
  );
}

// 購入予定（ほしいもの）。所持品の一覧とは別の画面にし、件数や絞り込みには混ぜない
export default function WishlistPage() {
  const query = useCollection();
  const collection = query.data;
  const platforms = collection?.platforms ?? NO_PLATFORMS;
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<{ entry: WishlistEntry; key: number } | null>(null);

  const platformIds = useMemo(() => new Set(platforms.map((p) => p.id)), [platforms]);
  const selected = useMemo(
    () =>
      new Set(
        (params.get("platform") ?? "")
          .split(",")
          .map((v) => v.trim())
          .filter((v) => platformIds.has(v)),
      ),
    [params, platformIds],
  );
  const counts = useMemo(
    () => (collection ? wishlistPlatformCounts(collection) : new Map<string, number>()),
    [collection],
  );
  const entries = useMemo(
    () => (collection ? wishlistEntries(collection, selected) : []),
    [collection, selected],
  );
  const platformById = useMemo(() => new Map(platforms.map((p) => [p.id, p])), [platforms]);
  const imageUrls = useImageUrls(entries.map((e) => e.imageKey));
  // 絞り込みには、購入予定にある機種と、今選んでいる機種を機種マスターの順で出す
  const filterPlatforms = [...platforms]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((p) => counts.has(p.id) || selected.has(p.id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const joined = filterPlatforms
      .map((p) => p.id)
      .filter((p) => next.has(p))
      .join(",");
    setParams(joined === "" ? {} : { platform: joined }, { replace: true });
  };

  const total = collection?.wishlist?.length ?? 0;

  return (
    <div className="mx-auto grid max-w-[640px] gap-4 px-4 pt-[18px] pb-10">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-medium">購入予定</h2>
        <AddButton />
      </div>

      {query.isError ? (
        <div className="py-10 text-center">
          <p className="text-muted-foreground">読み込めませんでした</p>
          <Button variant="outline" className="mt-4" onClick={() => void query.refetch()}>
            もう一度読み込む
          </Button>
        </div>
      ) : !collection ? (
        <div
          aria-busy="true"
          aria-label="読み込み中"
          className="h-40 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none"
        />
      ) : total === 0 ? (
        <div className="grid justify-items-center gap-3 py-12 text-center">
          <p className="text-muted-foreground">購入予定はまだありません</p>
          <p className="text-sm text-muted-foreground">
            ほしいソフトを入れておくと、お店で検索したときに「購入予定」と出ます。
          </p>
          <AddButton />
        </div>
      ) : (
        <>
          {filterPlatforms.length > 1 && (
            <div role="group" aria-label="機種" className="flex flex-wrap gap-1.5">
              {filterPlatforms.map((p) => {
                const on = selected.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      on
                        ? "border-selection bg-selection-soft text-selection"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      style={{ background: `var(--pf-${p.color})` }}
                      className="size-2.5 rounded-full"
                    />
                    {p.shortLabel}
                    <span className="min-w-[2ch] text-right tabular-nums">
                      {counts.get(p.id) ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {entries.length === 0 ? (
            <p className="py-12 text-center text-muted-foreground">条件に合うものはありません</p>
          ) : (
            <ul aria-label="購入予定" className="grid gap-2">
              {entries.map((entry) => {
                const platform = platformById.get(entry.platformId);
                return (
                  <li
                    key={entry.item.id}
                    className="flex items-center gap-3 rounded-[12px] border p-2.5"
                  >
                    {platform && (
                      <CoverArt
                        title={entry.title}
                        platform={platform}
                        size="mini"
                        className="w-14"
                        imageUrl={entry.imageKey ? imageUrls.get(entry.imageKey)?.thumb : undefined}
                      />
                    )}
                    <div className="grid min-w-0 flex-1 gap-1">
                      <div
                        data-testid="wish-title"
                        className="line-clamp-2 text-[15px] leading-[1.4]"
                      >
                        {entry.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {platform && <PlatformBadge platform={platform} />}
                        {entry.editionName && (
                          <span className="text-xs text-muted-foreground">{entry.editionName}</span>
                        )}
                        {entry.ownedCopies > 0 && (
                          <span className="inline-flex h-5 items-center rounded-full bg-status-owned-soft px-2 text-xs font-medium text-status-owned">
                            もう持っています
                          </span>
                        )}
                      </div>
                      {entry.item.memo && (
                        <p className="line-clamp-2 text-[13px] break-words text-muted-foreground">
                          {entry.item.memo}
                        </p>
                      )}
                    </div>
                    <div className="grid flex-none gap-1.5">
                      <Button asChild className="h-10 rounded-[10px] px-3.5">
                        <Link to={`/register?wishlist=${entry.item.id}`}>買った</Link>
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-9 rounded-[10px] px-3.5 text-muted-foreground"
                        onClick={() => setEditing({ entry, key: Date.now() })}
                      >
                        編集
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {editing && (
        <WishlistItemDialog
          key={editing.key}
          entry={editing.entry}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
