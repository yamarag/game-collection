import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSubmit } from "./useSubmit";

// 開くたびに中身を作り直すので、呼ぶ側は開くごとに key を変えて描く
export function TitleDialog({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: string;
  onSave: (title: string) => Promise<void>;
}) {
  const inputId = useId();
  const [text, setText] = useState(initial);
  const { pending, error, submit, guardedOpenChange } = useSubmit(onOpenChange);
  const title = text.trim();

  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-5 rounded-[18px] p-[22px] sm:max-w-[460px]"
      >
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (title && !pending) void submit(() => onSave(title), "保存しました");
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-[19px]">タイトルを直す</DialogTitle>
          </DialogHeader>
          <div className="grid gap-1.5">
            <label htmlFor={inputId} className="text-[13px] text-muted-foreground">
              タイトル
            </label>
            <Input
              id={inputId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="h-11 rounded-[10px] px-3 text-base md:text-base"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="mx-0 mb-0 border-0 bg-transparent p-0">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-[10px] px-4"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              やめる
            </Button>
            <Button type="submit" className="h-10 rounded-[10px] px-4" disabled={!title || pending}>
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
