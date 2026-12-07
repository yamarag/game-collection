import { useId, useState } from "react";
import { useCollectionMutation } from "@/collection/CollectionApiContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DeleteDialog } from "@/routes/detail/DeleteDialog";
import { useSubmit } from "@/routes/detail/useSubmit";
import type { WishlistEntry } from "@/wishlist/entries";

// 購入予定の1件のメモを直し、購入予定から外す。呼ぶ側は開くごとに key を変えて描く
export function WishlistItemDialog({
  entry,
  onClose,
}: {
  entry: WishlistEntry;
  onClose: () => void;
}) {
  const memoId = useId();
  const [memo, setMemo] = useState(entry.item.memo);
  const [confirming, setConfirming] = useState(false);
  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const saveMemo = useCollectionMutation((api, text: string) =>
    api.updateWishlistMemo(entry.item.id, text),
  );
  const remove = useCollectionMutation((api, id: string) => api.deleteWishlistItem(id));

  return (
    <>
      <Dialog open={!confirming} onOpenChange={guardedOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="gap-5 rounded-[18px] p-[22px] sm:max-w-[460px]"
        >
          <form
            className="grid gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending)
                void submit(async () => void (await saveMemo.mutateAsync(memo)), "保存しました");
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-[19px] leading-snug">{entry.title}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-1.5">
              <label htmlFor={memoId} className="text-[13px] text-muted-foreground">
                メモ
              </label>
              <Textarea
                id={memoId}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                className="min-h-24 rounded-[10px] px-3 text-base md:text-base"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter className="mx-0 mb-0 flex-row flex-wrap justify-between gap-2 border-0 bg-transparent p-0">
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-[10px] px-4 text-destructive"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                購入予定から外す
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-[10px] px-4"
                  disabled={pending}
                  onClick={onClose}
                >
                  やめる
                </Button>
                <Button type="submit" className="h-10 rounded-[10px] px-4" disabled={pending}>
                  保存
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <DeleteDialog
        open={confirming}
        onOpenChange={(open) => {
          // 外したら一緒に閉じる。やめたら編集に戻る
          if (!open) setConfirming(false);
        }}
        title={`「${entry.title}」を購入予定から外しますか？`}
        message={
          entry.ownedCopies > 0
            ? "所持品はそのまま残ります。"
            : "この版は1本も持っていないので、版の情報も消えます。所持品は変わりません。"
        }
        confirmLabel="外す"
        doneMessage="購入予定から外しました"
        note="メモも消えます。"
        onConfirm={async () => {
          await remove.mutateAsync(entry.item.id);
          onClose();
        }}
      />
    </>
  );
}
