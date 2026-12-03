import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { Link, useLocation, useNavigate, useParams, type To } from "react-router";
import type { CopyInput, EditionInput } from "@/collection/api";
import { useCollection, useCollectionMutation } from "@/collection/CollectionApiContext";
import { deleteImpact } from "@/collection/deleteImpact";
import type { Copy, Edition, Platform, Work } from "@/collection/types";
import { ConditionMeter } from "@/components/collection/ConditionMeter";
import { CoverArt } from "@/components/collection/CoverArt";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import { CopyDialog } from "./detail/CopyDialog";
import { DeleteDialog } from "./detail/DeleteDialog";
import { EditionDialog } from "./detail/EditionDialog";
import { MoveEditionDialog } from "./detail/MoveEditionDialog";
import { TitleDialog } from "./detail/TitleDialog";
import { FORMAT_LABELS } from "./list/labels";

type DialogTarget =
  | { type: "title" }
  | { type: "addEdition" }
  | { type: "editEdition"; edition: Edition }
  | { type: "moveEdition"; edition: Edition; leavesWork: boolean }
  | { type: "addCopy"; editionId: string }
  | { type: "editCopy"; copy: Copy }
  | { type: "deleteCopy"; copy: Copy; message: string; leavesList: boolean };

// 一覧から来たときの条件（"?platform=…" など）。なければ条件なしの一覧へ戻る
function readListSearch(state: unknown): string {
  const s = (state as { listSearch?: unknown } | null)?.listSearch;
  return typeof s === "string" && s.startsWith("?") ? s : "";
}

const editionLabel = (platform: Platform | undefined, edition: Edition) =>
  [platform?.name, edition.editionName].filter(Boolean).join(" ");

const ACTION = "h-10 rounded-[10px] px-4 font-normal";

export default function WorkPage() {
  const { workId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const backTo: To = { pathname: "/", search: readListSearch(location.state) };
  const query = useCollection();
  const collection = query.data;
  const platformById = useMemo(
    () => new Map((collection?.platforms ?? []).map((p) => [p.id, p])),
    [collection],
  );

  // 開くたびに key を変え、ダイアログの中身を作り直す。閉じるときは open だけ落として、閉じる動きを残す
  const [dialog, setDialog] = useState<{ key: number; open: boolean; target: DialogTarget } | null>(
    null,
  );
  const openDialog = (target: DialogTarget) =>
    setDialog((d) => ({ key: (d?.key ?? 0) + 1, open: true, target }));
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog((d) => d && { ...d, open: false });
  };
  // この作品が一覧から消える操作（最後の1本の削除、最後の版の付け替え）の間は、
  // 消えた作品を「見つかりませんでした」と出さない。作品ごとに覚え、移した先の画面には持ち越さない
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const leaving = leavingId !== null && leavingId === workId;

  const updateTitle = useCollectionMutation((api, a: { workId: string; title: string }) =>
    api.updateWorkTitle(a.workId, a.title),
  );
  const addCopy = useCollectionMutation((api, a: { editionId: string; input: CopyInput }) =>
    api.addCopy(a.editionId, a.input),
  );
  const updateCopy = useCollectionMutation((api, a: { copyId: string; input: CopyInput }) =>
    api.updateCopy(a.copyId, a.input),
  );
  const updateEdition = useCollectionMutation(
    (api, a: { editionId: string; input: EditionInput }) => api.updateEdition(a.editionId, a.input),
  );
  const addEdition = useCollectionMutation(
    (api, a: { workId: string; edition: EditionInput; copy: CopyInput }) =>
      api.addEdition(a.workId, a.edition, a.copy),
  );
  const moveEdition = useCollectionMutation(
    (api, a: { editionId: string; targetWorkId: string | null }) =>
      api.moveEdition(a.editionId, a.targetWorkId),
  );
  const deleteCopy = useCollectionMutation((api, copyId: string) => api.deleteCopy(copyId));

  if (!collection) {
    return (
      <Page backTo={backTo}>
        {query.isError ? (
          <div className="py-15 text-center">
            <p className="text-muted-foreground">読み込めませんでした</p>
            <Button variant="outline" className="mt-4" onClick={() => void query.refetch()}>
              もう一度読み込む
            </Button>
          </div>
        ) : (
          <div aria-busy="true" aria-label="読み込み中" className="mt-2.5 flex gap-7">
            <div className="aspect-[5/7] w-[180px] animate-pulse rounded-[6px_10px_10px_6px] bg-muted motion-reduce:animate-none max-[760px]:w-[140px]" />
          </div>
        )}
      </Page>
    );
  }

  const work = collection.works.find((w) => w.id === workId);
  // 一覧と同じく、手元に1本以上ある版だけを出す（購入予定にだけある版は出さない）
  const editions = work?.editions.filter((e) => e.copies.length > 0) ?? [];
  if (!work || editions.length === 0) {
    if (leaving) return null;
    return (
      <Page backTo={backTo}>
        <p className="py-15 text-center text-muted-foreground">見つかりませんでした</p>
      </Page>
    );
  }

  const total = editions.reduce((n, e) => n + e.copies.length, 0);
  const platforms = [...new Set(editions.map((e) => e.platformId))]
    .flatMap((id) => platformById.get(id) ?? [])
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const confirmDelete = (copy: Copy) => {
    const impact = deleteImpact(collection, copy.id);
    const edition = editions.find((e) => e.id === copy.editionId)!;
    const message =
      impact === "work"
        ? `最後の1本なので、作品「${work.title}」も一覧から消えます。`
        : impact === "edition"
          ? `この版の最後の1本なので、版（${editionLabel(platformById.get(edition.platformId), edition)}）も消えます。`
          : "この1本の記録を消します。";
    openDialog({ type: "deleteCopy", copy, message, leavesList: total === 1 });
  };

  const target = dialog?.target;
  return (
    <Page backTo={backTo}>
      <WorkHeader
        work={work}
        platforms={platforms}
        total={total}
        onEditTitle={() => openDialog({ type: "title" })}
        onAddEdition={() => openDialog({ type: "addEdition" })}
      />
      {editions.map((edition) => {
        const platform = platformById.get(edition.platformId);
        return (
          <EditionSection
            key={edition.id}
            edition={edition}
            platform={platform}
            onAddCopy={() => openDialog({ type: "addCopy", editionId: edition.id })}
            onEditEdition={() => openDialog({ type: "editEdition", edition })}
            onMoveEdition={() =>
              openDialog({ type: "moveEdition", edition, leavesWork: work.editions.length === 1 })
            }
            onEditCopy={(copy) => openDialog({ type: "editCopy", copy })}
            onDeleteCopy={confirmDelete}
          />
        );
      })}

      {dialog && target?.type === "title" && (
        <TitleDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          initial={work.title}
          onSave={(title) => updateTitle.mutateAsync({ workId: work.id, title })}
        />
      )}
      {dialog && target?.type === "addEdition" && (
        <EditionDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="add"
          platforms={collection.platforms}
          onSave={async (edition, copy) => {
            await addEdition.mutateAsync({ workId: work.id, edition, copy });
          }}
        />
      )}
      {dialog && target?.type === "editEdition" && (
        <EditionDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="edit"
          initial={target.edition}
          platforms={collection.platforms}
          onSave={(input) => updateEdition.mutateAsync({ editionId: target.edition.id, input })}
        />
      )}
      {dialog && target?.type === "moveEdition" && (
        <MoveEditionDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          works={collection.works}
          currentWorkId={work.id}
          leavesWork={target.leavesWork}
          onMove={async (targetWorkId) => {
            if (target.leavesWork) setLeavingId(work.id);
            try {
              const movedTo = await moveEdition.mutateAsync({
                editionId: target.edition.id,
                targetWorkId,
              });
              navigate(`/works/${movedTo}`, { state: location.state });
            } catch (e) {
              setLeavingId(null);
              throw e;
            }
          }}
        />
      )}
      {dialog && target?.type === "addCopy" && (
        <CopyDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="add"
          onSave={(input) => addCopy.mutateAsync({ editionId: target.editionId, input })}
        />
      )}
      {dialog && target?.type === "editCopy" && (
        <CopyDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="edit"
          initial={target.copy}
          onSave={(input) => updateCopy.mutateAsync({ copyId: target.copy.id, input })}
        />
      )}
      {dialog && target?.type === "deleteCopy" && (
        <DeleteDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          title="この1本を削除しますか"
          message={target.message}
          onConfirm={async () => {
            if (target.leavesList) setLeavingId(work.id);
            try {
              const removed = await deleteCopy.mutateAsync(target.copy.id);
              if (removed === "work" || target.leavesList) navigate(backTo);
            } catch (e) {
              setLeavingId(null);
              throw e;
            }
          }}
        />
      )}
    </Page>
  );
}

function Page({ backTo, children }: { backTo: To; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[980px] px-[max(3vw,16px)] pt-[18px] pb-20">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1 rounded-md py-2 text-[15px] text-selection outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        一覧へ戻る（条件はそのまま）
      </Link>
      {children}
    </div>
  );
}

function WorkHeader({
  work,
  platforms,
  total,
  onEditTitle,
  onAddEdition,
}: {
  work: Work;
  platforms: Platform[];
  total: number;
  onEditTitle: () => void;
  onAddEdition: () => void;
}) {
  return (
    <div className="mt-2.5 mb-[30px] flex items-end gap-7 max-[760px]:flex-col max-[760px]:items-start">
      {platforms[0] && <CoverArt title={work.title} platform={platforms[0]} size="detail" />}
      <div className="min-w-0">
        <h2 className="mb-2.5 text-[32px] leading-[1.15] font-medium text-balance">{work.title}</h2>
        <div className="flex flex-wrap items-center gap-1">
          {platforms.map((p) => (
            <PlatformBadge key={p.id} platform={p} />
          ))}
          <span className="ml-0.5 text-xs text-muted-foreground tabular-nums">合計 {total}本</span>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button variant="outline" className={ACTION} onClick={onEditTitle}>
            タイトルを直す
          </Button>
          <Button variant="outline" className={ACTION} onClick={onAddEdition}>
            別の機種の版を追加
          </Button>
        </div>
      </div>
    </div>
  );
}

function EditionSection({
  edition,
  platform,
  onAddCopy,
  onEditEdition,
  onMoveEdition,
  onEditCopy,
  onDeleteCopy,
}: {
  edition: Edition;
  platform: Platform | undefined;
  onAddCopy: () => void;
  onEditEdition: () => void;
  onMoveEdition: () => void;
  onEditCopy: (copy: Copy) => void;
  onDeleteCopy: (copy: Copy) => void;
}) {
  const headingId = `edition-${edition.id}`;
  return (
    <section aria-labelledby={headingId} className="border-t pt-[22px] pb-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {platform && <PlatformBadge platform={platform} />}
        <h3 id={headingId} className="text-[19px] font-medium">
          {platform?.name}
          {edition.editionName && (
            <>
              {" "}
              <span className="ml-[0.5em]">{edition.editionName}</span>
            </>
          )}
        </h3>
        {edition.jan && (
          <span className="text-[13px] text-muted-foreground tabular-nums">JAN {edition.jan}</span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" className={ACTION} onClick={onAddCopy}>
            もう1本追加
          </Button>
          <Button variant="outline" className={ACTION} onClick={onEditEdition}>
            版を直す
          </Button>
          <Button variant="outline" className={ACTION} onClick={onMoveEdition}>
            別の作品へ移す
          </Button>
        </div>
      </div>
      <ul className="mt-3.5 grid gap-2.5">
        {edition.copies.map((copy) => (
          <CopyRow
            key={copy.id}
            copy={copy}
            onEdit={() => onEditCopy(copy)}
            onDelete={() => onDeleteCopy(copy)}
          />
        ))}
      </ul>
    </section>
  );
}

function CopyRow({
  copy,
  onEdit,
  onDelete,
}: {
  copy: Copy;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const yesNo = (v: boolean | null) => (
    <em className="text-foreground not-italic">{v ? "あり" : "なし"}</em>
  );
  return (
    <li className="grid grid-cols-[7.5em_10em_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl bg-sidebar px-3.5 py-3 max-[760px]:grid-cols-[1fr_auto]">
      <span className="justify-self-start rounded-full border px-2.5 py-0.5 text-[13px]">
        {FORMAT_LABELS[copy.format]}
      </span>
      {copy.format === "package" && copy.condition !== null ? (
        <>
          <ConditionMeter condition={copy.condition} labelClassName="text-sm text-foreground" />
          <span className="text-sm text-muted-foreground">
            箱 {yesNo(copy.hasBox)}
            {"\u3000"}説明書 {yesNo(copy.hasManual)}
          </span>
        </>
      ) : (
        <>
          <span className="text-sm text-muted-foreground">状態・付属なし</span>
          <span />
        </>
      )}
      <span className="flex gap-1.5">
        <Button variant="outline" className="h-9 rounded-[10px] px-3 font-normal" onClick={onEdit}>
          編集
        </Button>
        <Button
          variant="outline"
          className="h-9 rounded-[10px] px-3 font-normal text-destructive hover:text-destructive"
          onClick={onDelete}
        >
          削除
        </Button>
      </span>
      {copy.memo && (
        <span className="col-start-3 text-sm break-words max-[760px]:col-span-full max-[760px]:col-start-1">
          {copy.memo}
        </span>
      )}
    </li>
  );
}
