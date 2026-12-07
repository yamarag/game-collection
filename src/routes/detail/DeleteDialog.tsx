import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useSubmit } from "./useSubmit";

export function DeleteDialog({
  open,
  onOpenChange,
  title,
  message,
  onConfirm,
  confirmLabel = "削除する",
  doneMessage = "削除しました",
  note = "元には戻せません。",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  onConfirm: () => Promise<void>;
  confirmLabel?: string;
  doneMessage?: string;
  note?: string;
}) {
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  return (
    <AlertDialog open={open} onOpenChange={guardedOpenChange}>
      <AlertDialogContent className="gap-5 rounded-[18px] p-[22px] data-[size=default]:sm:max-w-[460px]">
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle className="text-[19px]">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-base text-foreground">
            {message}
          </AlertDialogDescription>
          <p className="text-sm text-muted-foreground">{note}</p>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter className="mx-0 mb-0 flex-row justify-end border-0 bg-transparent p-0">
          <AlertDialogCancel className="h-10 rounded-[10px] px-4" disabled={pending}>
            やめる
          </AlertDialogCancel>
          {/* AlertDialogAction は押すとすぐ閉じるので、終わるまで開いておけるよう普通のボタンにする */}
          <Button
            className="h-10 rounded-[10px] bg-destructive px-4 text-white hover:bg-destructive/85 dark:bg-destructive dark:text-background"
            disabled={pending}
            onClick={() => void submit(onConfirm, doneMessage)}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
