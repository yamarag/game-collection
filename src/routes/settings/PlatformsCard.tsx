import { useMemo, useState } from "react";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useCollection } from "@/collection/CollectionApiContext";
import type { Platform } from "@/collection/types";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { SortableList } from "@/components/settings/SortableList";
import { Button } from "@/components/ui/button";
import { platformUsage, usageText } from "@/settings/platformForm";
import { moveItem } from "@/settings/reorder";
import { usePlatformMutations } from "@/settings/SettingsApiContext";
import { PlatformDialog } from "./PlatformDialog";
import { SettingsCard } from "./SettingsCard";
import { LoadError } from "./SourcePriorityCard";

type DialogState = { mode: "add" } | { mode: "edit"; platform: Platform };

export function PlatformsCard() {
  const query = useCollection();
  const { add, update, reorder } = usePlatformMutations();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const platforms = useMemo(
    () => [...(query.data?.platforms ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [query.data],
  );
  const usage = useMemo(() => (query.data ? platformUsage(query.data) : new Map()), [query.data]);

  const openDialog = (next: DialogState) => {
    setDialogKey((k) => k + 1);
    setDialog(next);
  };
  const nextSortOrder = Math.max(0, ...platforms.map((p) => p.sortOrder)) + 1;

  return (
    <SettingsCard
      title="機種"
      lead="一覧のバッジ、絞り込み、登録の選択肢に、この順で出ます。動かすとすぐに保存します。"
      action={
        <Button
          type="button"
          className="h-10 rounded-[10px] px-4 font-normal"
          disabled={!query.data}
          onClick={() => openDialog({ mode: "add" })}
        >
          <PlusIcon aria-hidden="true" />
          機種を追加
        </Button>
      }
    >
      {query.isError ? (
        <LoadError onRetry={() => query.refetch()} />
      ) : !query.data ? (
        <div
          aria-busy="true"
          aria-label="読み込み中"
          className="h-40 animate-pulse rounded-xl bg-muted motion-reduce:animate-none"
        />
      ) : (
        <SortableList
          label="機種"
          items={platforms}
          getId={(p) => p.id}
          getLabel={(p) => p.name}
          onMove={(from, to) => reorder.mutate(moveItem(platforms, from, to).map((p) => p.id))}
          renderItem={(p) => (
            <>
              <span className="flex w-[52px] flex-none justify-center">
                <PlatformBadge platform={p} />
              </span>
              <span className="flex min-w-0 flex-col leading-snug">
                <span className="truncate">{p.name}</span>
                <small className="text-[13px] text-muted-foreground max-[600px]:hidden">
                  {usageText(usage.get(p.id))}
                </small>
              </span>
            </>
          )}
          renderActions={(p) => (
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-[10px] px-3.5 font-normal max-[600px]:w-9 max-[600px]:px-0"
              aria-label={`${p.name}を編集`}
              onClick={() => openDialog({ mode: "edit", platform: p })}
            >
              <span className="max-[600px]:hidden">編集</span>
              <PencilIcon aria-hidden="true" />
            </Button>
          )}
        />
      )}
      {dialog && (
        <PlatformDialog
          key={dialogKey}
          mode={dialog.mode}
          platform={dialog.mode === "edit" ? dialog.platform : undefined}
          platforms={platforms}
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onSubmit={async (input) => {
            if (dialog.mode === "add") await add.mutateAsync({ input, sortOrder: nextSortOrder });
            else await update.mutateAsync({ id: dialog.platform.id, input });
          }}
        />
      )}
    </SettingsCard>
  );
}
