import { Link } from "react-router";
import type { Collection } from "@/collection/types";
import { Button, buttonVariants } from "@/components/ui/button";
import type { useImportSession } from "@/import/ImportSessionContext";
import type { ImportState } from "@/import/session";
import { cn } from "@/lib/utils";

type ReviewState = Extract<ImportState, { step: "review" }>;

// 4段目：登録の結果
export function ResultStep({
  state,
  collection,
  session,
}: {
  state: ReviewState;
  collection: Collection;
  session: ReturnType<typeof useImportSession>;
}) {
  const plan = state.plan ?? [];
  const rowsByNumber = new Map(state.rows.map((r) => [r.rowNumber, r]));
  const registered = Object.values(state.progress).reduce((s, p) => s + p.registered, 0);
  const unwished = Object.values(state.progress).filter((p) => p.wishlistRemoved).length;
  const failed = plan.flatMap((p) => {
    const row = rowsByNumber.get(p.rowNumber);
    const progress = state.progress[p.rowNumber];
    if (p.action.kind !== "register" || !row) return [];
    if (progress && progress.registered >= row.count) return [];
    return [
      {
        rowNumber: p.rowNumber,
        title: p.resolved?.title ?? row.title,
        error: progress?.error ?? "登録できませんでした",
      },
    ];
  });
  const skipped = plan.filter((p) => p.action.kind !== "register").length + state.rejected.length;
  const coverFailed = plan.flatMap((p) => {
    const row = rowsByNumber.get(p.rowNumber);
    if (!row || !state.progress[p.rowNumber]?.coverFailed) return [];
    return [{ rowNumber: p.rowNumber, title: p.resolved?.title ?? row.title }];
  });

  return (
    <div className="grid gap-6">
      <div className="grid gap-1.5">
        <p className="text-[22px] font-medium tabular-nums">{registered}本を登録しました</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {state.fileName}：飛ばした行 {skipped}行
          {failed.length > 0 && `、登録できなかった行 ${failed.length}行`}
          {unwished > 0 && `、購入予定から外した ${unwished}本`}
        </p>
      </div>

      {coverFailed.length > 0 && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground tabular-nums">
            {`${coverFailed.length}行はパッケージ画像を保存できませんでした。詳細の画面から付けられます。`}
          </p>
          <ul
            aria-label="パッケージ画像を保存できなかった行"
            className="grid gap-1.5 rounded-[12px] border p-4 text-sm"
          >
            {coverFailed.map((f) => (
              <li key={f.rowNumber} className="flex flex-wrap gap-x-3">
                <span className="tabular-nums text-muted-foreground">{f.rowNumber}行目</span>
                <span>{f.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {failed.length > 0 && (
        <ul
          aria-label="登録できなかった行"
          className="grid gap-1.5 rounded-[12px] border p-4 text-sm"
        >
          {failed.map((f) => (
            <li key={f.rowNumber} className="flex flex-wrap gap-x-3">
              <span className="tabular-nums text-muted-foreground">{f.rowNumber}行目</span>
              <span>{f.title}</span>
              <span className="text-destructive">{f.error}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-3">
        {failed.length > 0 && (
          <Button
            className="h-11 rounded-[10px] px-5"
            onClick={() => void session.register(collection)}
          >
            失敗した行をもう一度登録
          </Button>
        )}
        <Link
          to="/"
          className={cn(
            buttonVariants({ variant: failed.length ? "outline" : "default" }),
            "h-11 rounded-[10px] px-5",
          )}
        >
          一覧を見る
        </Link>
        <Button variant="outline" className="h-11 rounded-[10px] px-5" onClick={session.reset}>
          別のファイルを取り込む
        </Button>
      </div>
    </div>
  );
}
