import { useState } from "react";
import { toast } from "sonner";

// ダイアログの保存・削除。実行中は押せないようにし、成功したら知らせて閉じ、
// 失敗したら閉じずにエラー文を出す
export function useSubmit(onOpenChange: (open: boolean) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (action: () => Promise<void>, done: string) => {
    setPending(true);
    setError(null);
    try {
      await action();
      toast.success(done);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  };

  // 実行中は Esc や外側のクリックで閉じない
  const guardedOpenChange = (open: boolean) => {
    if (!pending) onOpenChange(open);
  };

  return { pending, error, submit, guardedOpenChange };
}
