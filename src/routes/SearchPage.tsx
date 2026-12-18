import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useCollection } from "@/collection/CollectionApiContext";
import type { Platform } from "@/collection/types";
import { CoverArt } from "@/components/collection/CoverArt";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useImageUrls, type ImageUrls } from "@/images/useImageUrls";
import { cn } from "@/lib/utils";
import { BarcodeScanner } from "@/register/BarcodeScanner";
import { canUseCamera } from "@/register/camera";
import {
  parseSearchInput,
  searchCollection,
  type SearchHit,
  type SearchQuery,
} from "@/search/search";

const TAG = "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium";

function HitRow({
  hit,
  platformById,
  imageUrls,
}: {
  hit: SearchHit;
  platformById: ReadonlyMap<string, Platform>;
  imageUrls: ImageUrls;
}) {
  const owned = hit.status === "owned";
  const platforms = hit.platformIds.flatMap((id) => platformById.get(id) ?? []);
  const coverPlatform =
    platforms[0] ?? platformById.get(hit.wished[0]?.platformId ?? "") ?? undefined;
  const to = !owned
    ? "/wishlist"
    : hit.kind === "work"
      ? `/works/${hit.id}`
      : `/consoles/${hit.id}`;
  return (
    <li>
      <Link
        to={to}
        className={cn(
          "flex items-center gap-3 rounded-[12px] p-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          owned ? "bg-status-owned-soft" : "bg-status-wish-soft",
        )}
      >
        {coverPlatform && (
          <CoverArt
            title={hit.title}
            platform={coverPlatform}
            size="mini"
            imageUrl={hit.imageKey ? imageUrls.get(hit.imageKey)?.thumb : undefined}
          />
        )}
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap gap-1">
            {owned && (
              <span className={cn(TAG, "bg-background text-status-owned")}>持っています</span>
            )}
            {hit.wished.map((w) => (
              <span key={w.itemId} className={cn(TAG, "bg-background text-status-wish")}>
                購入予定 {platformById.get(w.platformId)?.shortLabel ?? ""}
              </span>
            ))}
          </div>
          <div className="line-clamp-2 text-[15px] leading-[1.4]">{hit.title}</div>
          {owned && (
            <div className="flex flex-wrap items-center gap-1">
              {platforms.map((p) => (
                <PlatformBadge key={p.id} platform={p} />
              ))}
              <span className="ml-0.5 text-xs text-muted-foreground tabular-nums">
                {hit.count}
                {hit.kind === "console" ? "台" : "本"}
              </span>
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

function NotFound({ query }: { query: SearchQuery }) {
  const param =
    query.kind === "jan" ? `jan=${query.jan}` : `title=${encodeURIComponent(query.text)}`;
  return (
    <div className="grid gap-3 rounded-[12px] border border-dashed border-status-none/50 bg-status-none-soft p-3.5">
      <div className="grid gap-1">
        <span className={cn(TAG, "w-fit bg-background text-status-none")}>まだ持っていません</span>
        <p className="text-sm text-muted-foreground">
          {query.kind === "jan"
            ? `JAN ${query.jan} は所持品にも購入予定にもありません`
            : `「${query.text}」は所持品にも購入予定にもありません`}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button asChild className="h-11 rounded-[10px] text-base">
          <Link to={`/register?${param}`}>登録する</Link>
        </Button>
        <Button asChild variant="outline" className="h-11 rounded-[10px] text-base">
          <Link to={`/wishlist/new?${param}`}>購入予定に追加</Link>
        </Button>
      </div>
    </div>
  );
}

// iPhone の検索：所持品と購入予定を、タイトルか JAN でまとめて探す（外部の取得元は使わない）
export default function SearchPage() {
  const query = useCollection();
  const [params, setParams] = useSearchParams();
  // 欄の値は画面で持ち、URL には後から写す（日本語の入力の途中で欄の値を置き換えないため。イシュー #16）
  const [text, setText] = useState(() => params.get("q") ?? "");
  const [scanning, setScanning] = useState(false);
  const camera = useMemo(() => canUseCamera(), []);

  useEffect(() => {
    if ((params.get("q") ?? "") === text) return;
    setParams(text === "" ? {} : { q: text }, { replace: true });
  }, [text, params, setParams]);

  const collection = query.data;
  const searchQuery = useMemo(() => parseSearchInput(text), [text]);
  const hits = useMemo(
    () => (collection && searchQuery ? searchCollection(collection, searchQuery) : []),
    [collection, searchQuery],
  );
  const platformById = useMemo(
    () => new Map((collection?.platforms ?? []).map((p) => [p.id, p])),
    [collection],
  );
  const imageUrls = useImageUrls(hits.map((h) => h.imageKey));

  return (
    <div className="mx-auto grid max-w-[560px] gap-4 px-4 pt-[18px] pb-10">
      <h2 className="text-xl font-medium">検索</h2>
      <div className="flex gap-2">
        <Input
          type="search"
          aria-label="タイトルかJAN"
          placeholder="タイトルかJAN"
          enterKeyHint="search"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-11 flex-1 rounded-[10px] px-3 text-base md:text-base"
        />
        {camera && (
          <Button
            variant="outline"
            className="h-11 rounded-[10px] px-3.5 text-[15px]"
            aria-pressed={scanning}
            onClick={() => setScanning((v) => !v)}
          >
            {scanning ? "閉じる" : "カメラで読む"}
          </Button>
        )}
      </div>
      {scanning && (
        <BarcodeScanner
          onDetected={(jan) => {
            setText(jan);
            setScanning(false);
          }}
        />
      )}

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
      ) : !searchQuery ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          タイトルかJANを入れると、所持品と購入予定をまとめて探します
        </p>
      ) : (
        <div className="grid gap-2.5">
          <p aria-live="polite" className="text-[13px] text-muted-foreground tabular-nums">
            所持品と購入予定から {hits.length}件
          </p>
          {hits.length === 0 ? (
            <NotFound query={searchQuery} />
          ) : (
            <ul aria-label="検索の結果" className="grid gap-2">
              {hits.map((hit) => (
                <HitRow
                  key={`${hit.kind}:${hit.id}`}
                  hit={hit}
                  platformById={platformById}
                  imageUrls={imageUrls}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
