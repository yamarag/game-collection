import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { SortableList } from "@/components/settings/SortableList";
import { Button } from "@/components/ui/button";
import { moveItem } from "@/settings/reorder";
import { useSaveSourcePriority, useSourcePriority } from "@/settings/SettingsApiContext";
import { DEFAULT_SOURCE_PRIORITY, SOURCE_LABELS, type SourceId } from "@/settings/sources";
import { SettingsCard } from "./SettingsCard";

const LIST_LABEL = "情報の取得元の順番";

export function SourcePriorityCard() {
  const query = useSourcePriority();
  const save = useSaveSourcePriority();
  const [saved, setSaved] = useState(false);
  const order = query.data ?? [...DEFAULT_SOURCE_PRIORITY];
  const isDefault = order.every((id, i) => id === DEFAULT_SOURCE_PRIORITY[i]);

  const saveOrder = (next: SourceId[]) => {
    setSaved(false);
    save.mutate(next, { onSuccess: () => setSaved(true) });
  };

  return (
    <SettingsCard
      title={LIST_LABEL}
      lead="登録で候補を探すとき、上から順に試し、見つかったところで止めます。JANで探すときは、JANで探せないIGDBを飛ばします。"
    >
      {query.isError ? (
        <LoadError onRetry={() => query.refetch()} />
      ) : !query.data ? (
        // 読み込む前に動かすと、保存済みの順を初期の順で上書きしてしまうので、並びを出さない
        <ListSkeleton rows={3} />
      ) : (
        <SortableList
          label={LIST_LABEL}
          items={order}
          getId={(id) => id}
          getLabel={(id) => SOURCE_LABELS[id].name}
          onMove={(from, to) => saveOrder(moveItem(order, from, to))}
          renderItem={(id, index) => (
            <>
              <span className="grid size-[26px] flex-none place-items-center rounded-full bg-muted text-[13px] tabular-nums max-[600px]:hidden">
                {index + 1}
              </span>
              <span className="flex min-w-0 flex-col leading-snug">
                {SOURCE_LABELS[id].name}
                <small className="text-[13px] text-muted-foreground max-[600px]:hidden">
                  {SOURCE_LABELS[id].note}
                </small>
              </span>
            </>
          )}
        />
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-[10px] px-3.5 font-normal"
          disabled={isDefault || !query.data}
          onClick={() => saveOrder([...DEFAULT_SOURCE_PRIORITY])}
        >
          初期の順（楽天→Yahoo!→IGDB）に戻す
        </Button>
        {/* 表示の場所は最初から幅を取っておき、出し入れで配置がずれないようにする */}
        <span role="status" className="inline-flex min-w-[9em] items-center gap-1.5">
          {saved && (
            <>
              <CheckIcon aria-hidden="true" className="size-3.5" />
              保存しました
            </>
          )}
        </span>
      </div>
    </SettingsCard>
  );
}

export function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="読み込み中"
      style={{ height: rows * 56 + 2 }}
      className="animate-pulse rounded-xl border bg-muted motion-reduce:animate-none"
    />
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-xl border py-8 text-center">
      <p className="text-muted-foreground">読み込めませんでした</p>
      <Button variant="outline" className="mt-3" onClick={onRetry}>
        もう一度読み込む
      </Button>
    </div>
  );
}
