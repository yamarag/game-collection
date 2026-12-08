import { useQuery } from "@tanstack/react-query";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import type { BackupStatus } from "../../../relay/src/api-types";
import { Button } from "@/components/ui/button";
import { RelayError } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { SettingsCard } from "./SettingsCard";
import { ListSkeleton } from "./SourcePriorityCard";

// 定期実行は日本時間の 3:00 なので、日時も日本時間で出す
const dateTime = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

// 読めない日時は、画面を落とさないよう、届いた文字列のまま出す
function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dateTime.format(date);
}

const lastSuccessText = (status: BackupStatus) =>
  status.lastSuccessAt
    ? `最後に成功した日時：${formatTime(status.lastSuccessAt)}`
    : "まだ一度も成功していません";

// 最後の結果が失敗か。成功より前の失敗の理由は、もう当てはまらないので出さない
function failedLast(status: BackupStatus): boolean {
  if (!status.lastFailureAt) return false;
  if (!status.lastSuccessAt) return true;
  return Date.parse(status.lastFailureAt) > Date.parse(status.lastSuccessAt);
}

export function BackupCard() {
  const relay = useRelayApi();
  const query = useQuery({
    queryKey: ["backupStatus"],
    queryFn: () => relay!.backupStatus(),
    enabled: relay !== null,
    // 開いたままの間に次のバックアップが失敗しても気づけるよう、画面に戻ったときと1時間ごとに問い合わせ直す
    refetchOnWindowFocus: true,
    refetchInterval: 60 * 60 * 1000,
  });

  return (
    <SettingsCard
      title="バックアップ"
      lead="中継役が毎日3:00（日本時間）に、データベースの全行を暗号化して保存します。画像のファイルは含みません。"
    >
      {!relay ? (
        <p className="rounded-[10px] bg-muted px-4 py-3 text-sm text-muted-foreground">
          中継役のURL（VITE_RELAY_URL）が設定されていないので、バックアップの状態は確かめられません
        </p>
      ) : query.data ? (
        <>
          <StatusView status={query.data} />
          {/* 問い合わせ直しに失敗しても、分かっていた警告は消さない */}
          {query.isError && (
            <p className="mt-2 text-sm text-muted-foreground">
              最新の状態を確かめられませんでした（前に確かめた結果を出しています）
            </p>
          )}
        </>
      ) : query.isError ? (
        // 問い合わせられなかっただけで、バックアップが失敗したとは限らないので、警告の色にしない
        <div className="rounded-xl border py-6 text-center">
          <p className="text-muted-foreground">バックアップの状態を確かめられませんでした</p>
          {query.error instanceof RelayError && (
            <p className="mt-1 text-sm text-muted-foreground">{query.error.message}</p>
          )}
          <Button variant="outline" className="mt-3" onClick={() => void query.refetch()}>
            もう一度確かめる
          </Button>
        </div>
      ) : (
        <ListSkeleton rows={1} />
      )}
    </SettingsCard>
  );
}

function StatusView({ status }: { status: BackupStatus }) {
  if (!status.needsAttention) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CheckIcon aria-hidden="true" className="size-3.5" />
        {lastSuccessText(status)}
      </p>
    );
  }
  return (
    <div
      role="alert"
      className="flex gap-2.5 rounded-[10px] bg-destructive/8 px-4 py-3 text-sm text-destructive"
    >
      <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 flex-none" />
      <div className="grid min-w-0 gap-1">
        <p className="font-medium">バックアップがうまくいっていません</p>
        <p>{lastSuccessText(status)}</p>
        {failedLast(status)
          ? status.lastError && <p className="break-words">失敗の理由：{status.lastError}</p>
          : status.lastSuccessAt && <p>最後の成功から26時間以上たっています</p>}
      </div>
    </div>
  );
}
