import { useState } from "react";
import { useLocation, useNavigate, useParams, type To } from "react-router";
import type { ConsoleModelInput, UnitInput } from "@/collection/api";
import { useCollection, useCollectionMutation } from "@/collection/CollectionApiContext";
import { consoleTitle } from "@/collection/shelf";
import type { ConsoleModel, ConsoleUnit, Platform } from "@/collection/types";
import { ConditionMeter } from "@/components/collection/ConditionMeter";
import { CoverArt } from "@/components/collection/CoverArt";
import { PhotoStrip } from "@/components/collection/PhotoStrip";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import { useImageUrls, type ImageUrls } from "@/images/useImageUrls";
import { useRelayApi } from "@/relay/RelayApiContext";
import { ConsoleModelDialog } from "./detail/ConsoleModelDialog";
import { DeleteDialog } from "./detail/DeleteDialog";
import {
  ACTION,
  DetailLoading,
  DetailNotFound,
  DetailPage,
  readListSearch,
} from "./detail/DetailPage";
import {
  saveConsoleModelEdit,
  saveUnitEdit,
  type CoverDraft,
  type PhotoEdit,
} from "./detail/imageEdits";
import { UnitDialog } from "./detail/UnitDialog";

type DialogTarget =
  | { type: "model" }
  | { type: "addUnit" }
  | { type: "editUnit"; unit: ConsoleUnit }
  | { type: "deleteUnit"; unit: ConsoleUnit; message: string; leavesList: boolean };

export default function ConsolePage() {
  const { modelId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const backTo: To = { pathname: "/", search: readListSearch(location.state) };
  const query = useCollection();
  const collection = query.data;

  // 開くたびに key を変え、ダイアログの中身を作り直す。閉じるときは open だけ落として、閉じる動きを残す
  const [dialog, setDialog] = useState<{ key: number; open: boolean; target: DialogTarget } | null>(
    null,
  );
  const openDialog = (target: DialogTarget) =>
    setDialog((d) => ({ key: (d?.key ?? 0) + 1, open: true, target }));
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog((d) => d && { ...d, open: false });
  };
  // 最後の1台を消す間は、消えた機種を「見つかりませんでした」と出さない
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const leaving = leavingId !== null && leavingId === modelId;

  const relay = useRelayApi();
  const updateModel = useCollectionMutation(
    (
      api,
      a: {
        modelId: string;
        input: ConsoleModelInput;
        cover: CoverDraft;
        savedKey: string | null;
      },
    ) => saveConsoleModelEdit({ api, relay }, a.modelId, a.input, a.cover, a.savedKey),
  );
  const addUnit = useCollectionMutation((api, a: { modelId: string; input: UnitInput }) =>
    api.addConsoleUnit(a.modelId, a.input),
  );
  const updateUnit = useCollectionMutation(
    (api, a: { unitId: string; input: UnitInput; edit: PhotoEdit }) =>
      saveUnitEdit({ api, relay }, a.unitId, a.input, a.edit),
  );
  const deleteUnit = useCollectionMutation((api, unitId: string) => api.deleteConsoleUnit(unitId));

  const shownModel = collection?.consoleModels.find((m) => m.id === modelId);
  const imageUrls = useImageUrls(
    shownModel
      ? [
          shownModel.imageKey,
          ...shownModel.units.flatMap((u) => (u.photos ?? []).map((p) => p.imageKey)),
        ]
      : [],
  );

  if (!collection) {
    return (
      <DetailPage backTo={backTo}>
        <DetailLoading isError={query.isError} onRetry={() => void query.refetch()} />
      </DetailPage>
    );
  }

  const model = collection.consoleModels.find((m) => m.id === modelId);
  const platform = collection.platforms.find((p) => p.id === model?.platformId);
  // 一覧と同じく、手元に1台以上あるものだけを出す
  if (!model || !platform || model.units.length === 0) {
    if (leaving) return null;
    return (
      <DetailPage backTo={backTo}>
        <DetailNotFound />
      </DetailPage>
    );
  }

  const title = consoleTitle(model, platform);
  const confirmDelete = (unit: ConsoleUnit) => {
    const last = model.units.length === 1;
    openDialog({
      type: "deleteUnit",
      unit,
      leavesList: last,
      message: last
        ? `最後の1台なので、「${title}」も一覧から消えます。`
        : "この1台の記録を消します。",
    });
  };

  const target = dialog?.target;
  return (
    <DetailPage backTo={backTo}>
      <ConsoleHeader
        model={model}
        platform={platform}
        title={title}
        imageUrls={imageUrls}
        onEditModel={() => openDialog({ type: "model" })}
        onAddUnit={() => openDialog({ type: "addUnit" })}
      />
      <ul className="grid gap-2.5 border-t pt-[22px]">
        {model.units.map((unit) => (
          <UnitRow
            key={unit.id}
            unit={unit}
            imageUrls={imageUrls}
            onEdit={() => openDialog({ type: "editUnit", unit })}
            onDelete={() => confirmDelete(unit)}
          />
        ))}
      </ul>

      {dialog && target?.type === "model" && (
        <ConsoleModelDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          platforms={collection.platforms}
          initial={model}
          image={{
            savedKey: model.imageKey ?? null,
            savedUrl: model.imageKey ? imageUrls.get(model.imageKey)?.original : undefined,
          }}
          canUpload={relay !== null}
          onSave={(input, cover) =>
            updateModel.mutateAsync({
              modelId: model.id,
              input,
              cover,
              savedKey: model.imageKey ?? null,
            })
          }
        />
      )}
      {dialog && target?.type === "addUnit" && (
        <UnitDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="add"
          onSave={(input) => addUnit.mutateAsync({ modelId: model.id, input })}
        />
      )}
      {dialog && target?.type === "editUnit" && (
        <UnitDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          mode="edit"
          initial={target.unit}
          photos={target.unit.photos ?? []}
          photoUrls={imageUrls}
          canUpload={relay !== null}
          onSave={(input, edit) => updateUnit.mutateAsync({ unitId: target.unit.id, input, edit })}
        />
      )}
      {dialog && target?.type === "deleteUnit" && (
        <DeleteDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={onOpenChange}
          title="この1台を削除しますか"
          message={target.message}
          onConfirm={async () => {
            if (target.leavesList) setLeavingId(model.id);
            try {
              const removed = await deleteUnit.mutateAsync(target.unit.id);
              if (removed === "model" || target.leavesList) navigate(backTo);
            } catch (e) {
              setLeavingId(null);
              throw e;
            }
          }}
        />
      )}
    </DetailPage>
  );
}

function ConsoleHeader({
  model,
  platform,
  title,
  imageUrls,
  onEditModel,
  onAddUnit,
}: {
  model: ConsoleModel;
  platform: Platform;
  title: string;
  imageUrls: ImageUrls;
  onEditModel: () => void;
  onAddUnit: () => void;
}) {
  return (
    <div className="mt-2.5 mb-[30px] flex items-end gap-7 max-[760px]:flex-col max-[760px]:items-start">
      <CoverArt
        title={title}
        platform={platform}
        size="detail"
        imageUrl={model.imageKey ? imageUrls.get(model.imageKey)?.original : undefined}
      />
      <div className="min-w-0">
        <h2 className="mb-2.5 text-[32px] leading-[1.15] font-medium text-balance">{title}</h2>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <PlatformBadge platform={platform} />
          {model.modelNumber && (
            <span className="text-[13px] text-muted-foreground">型番 {model.modelNumber}</span>
          )}
          {model.jan && (
            <span className="text-[13px] text-muted-foreground tabular-nums">JAN {model.jan}</span>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">
            合計 {model.units.length}台
          </span>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button variant="outline" className={ACTION} onClick={onAddUnit}>
            もう1台追加
          </Button>
          <Button variant="outline" className={ACTION} onClick={onEditModel}>
            機種の情報を直す
          </Button>
        </div>
      </div>
    </div>
  );
}

function UnitRow({
  unit,
  imageUrls,
  onEdit,
  onDelete,
}: {
  unit: ConsoleUnit;
  imageUrls: ImageUrls;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const yesNo = (v: boolean) => (
    <em className="text-foreground not-italic">{v ? "あり" : "なし"}</em>
  );
  return (
    <li className="grid grid-cols-[10em_minmax(0,1fr)_auto] items-center gap-3.5 rounded-xl bg-sidebar px-3.5 py-3 max-[760px]:grid-cols-[1fr_auto]">
      <ConditionMeter condition={unit.condition} labelClassName="text-sm text-foreground" />
      <span className="text-sm text-muted-foreground max-[760px]:order-3 max-[760px]:col-span-full">
        箱 {yesNo(unit.hasBox)}
        {"　"}説明書 {yesNo(unit.hasManual)}
        {"　"}付属品 {yesNo(unit.hasAccessories)}
      </span>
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
      {unit.memo && (
        <span className="col-start-2 text-sm break-words max-[760px]:order-4 max-[760px]:col-span-full max-[760px]:col-start-1">
          {unit.memo}
        </span>
      )}
      {unit.photos && unit.photos.length > 0 && (
        <div className="col-span-full max-[760px]:order-5">
          <PhotoStrip photos={unit.photos} urls={imageUrls} />
        </div>
      )}
    </li>
  );
}
