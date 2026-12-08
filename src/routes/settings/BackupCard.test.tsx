import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { BackupStatus } from "../../../relay/src/api-types";
import { RelayError, type RelayApi } from "@/relay/client";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { fakeSettingsApi, SettingsProviders } from "@/test/settingsProviders";
import { BackupCard } from "./BackupCard";

function renderCard(relay: RelayApi | null) {
  render(
    <SettingsProviders settingsApi={fakeSettingsApi().api} relay={relay}>
      <BackupCard />
    </SettingsProviders>,
  );
}

function relayWith(status: BackupStatus) {
  const relay = fakeSigningRelay();
  relay.backupStatus.mockResolvedValue(status);
  return relay;
}

// 日時は日本時間で出す（2026-12-07T18:00Z は 12月8日 3:00）
test("警告なし：最後に成功した日時を出し、警告は出さない", async () => {
  renderCard(
    relayWith({
      lastSuccessAt: "2026-12-07T18:00:05.000Z",
      lastFailureAt: null,
      lastError: null,
      needsAttention: false,
    }),
  );
  expect(await screen.findByText("最後に成功した日時：2026年12月8日 3:00")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("警告あり（最後が失敗）：最後に成功した日時と失敗の理由をそのまま出す", async () => {
  const lastError = "参照が合わない行があります：editions.work_id（1件）";
  renderCard(
    relayWith({
      lastSuccessAt: "2026-12-06T18:00:04.000Z",
      lastFailureAt: "2026-12-07T18:00:09.000Z",
      lastError,
      needsAttention: true,
    }),
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("バックアップがうまくいっていません");
  expect(alert).toHaveTextContent("最後に成功した日時：2026年12月7日 3:00");
  expect(screen.getByText(`失敗の理由：${lastError}`)).toBeInTheDocument();
});

test("警告あり（一度も成功していない）：まだ成功していないことと失敗の理由を出す", async () => {
  renderCard(
    relayWith({
      lastSuccessAt: null,
      lastFailureAt: "2026-12-07T18:00:09.000Z",
      lastError: "Supabase から読めませんでした（503）",
      needsAttention: true,
    }),
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("まだ一度も成功していません");
  expect(alert).toHaveTextContent("失敗の理由：Supabase から読めませんでした（503）");
});

test("警告あり（成功から時間がたった）：成功より前の失敗の理由は出さない", async () => {
  renderCard(
    relayWith({
      lastSuccessAt: "2026-12-05T18:00:04.000Z",
      lastFailureAt: "2026-12-04T18:00:09.000Z",
      lastError: "前の失敗",
      needsAttention: true,
    }),
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("最後に成功した日時：2026年12月6日 3:00");
  expect(alert).toHaveTextContent("最後の成功から26時間以上たっています");
  expect(alert).not.toHaveTextContent("前の失敗");
});

test("警告あり（まだ一度も動いていない）：まだ成功していないことだけを出す", async () => {
  renderCard(
    relayWith({ lastSuccessAt: null, lastFailureAt: null, lastError: null, needsAttention: true }),
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("まだ一度も成功していません");
  expect(alert).not.toHaveTextContent("26時間");
  expect(alert).not.toHaveTextContent("失敗の理由");
});

test("問い合わせ失敗：失敗とは言わず「確かめられませんでした」を出し、もう一度問い合わせられる", async () => {
  const relay = fakeSigningRelay();
  relay.backupStatus
    .mockRejectedValueOnce(new RelayError("network_error", "中継役に接続できませんでした", 0))
    .mockResolvedValueOnce({
      lastSuccessAt: "2026-12-07T18:00:05.000Z",
      lastFailureAt: null,
      lastError: null,
      needsAttention: false,
    });
  renderCard(relay);
  expect(await screen.findByText("バックアップの状態を確かめられませんでした")).toBeInTheDocument();
  expect(screen.getByText("中継役に接続できませんでした")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByText(/うまくいっていません/)).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "もう一度確かめる" }));
  expect(await screen.findByText("最後に成功した日時：2026年12月8日 3:00")).toBeInTheDocument();
  expect(relay.backupStatus).toHaveBeenCalledTimes(2);
});

test("中継役なし：設定がないので確かめられないと出し、警告は出さない", () => {
  renderCard(null);
  expect(
    screen.getByText(
      "中継役のURL（VITE_RELAY_URL）が設定されていないので、バックアップの状態は確かめられません",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("読み込み中")).not.toBeInTheDocument();
});
