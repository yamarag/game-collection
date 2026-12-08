import { act, render, screen } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import type { BackupStatus } from "../../../relay/src/api-types";
import { RelayError, type RelayApi } from "@/relay/client";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { fakeSettingsApi, SettingsProviders } from "@/test/settingsProviders";
import { BackupCard } from "./BackupCard";

// 画面に戻ったときの扱いを変えるテストがあるので、毎回もとに戻す
afterEach(() => focusManager.setFocused(undefined));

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

test("画面に戻ったら問い合わせ直し、開いたままの間に失敗したことも出す", async () => {
  const relay = fakeSigningRelay();
  relay.backupStatus
    .mockResolvedValueOnce({
      lastSuccessAt: "2026-12-07T18:00:05.000Z",
      lastFailureAt: null,
      lastError: null,
      needsAttention: false,
    })
    .mockResolvedValueOnce({
      lastSuccessAt: "2026-12-07T18:00:05.000Z",
      lastFailureAt: "2026-12-08T18:00:09.000Z",
      lastError: "R2 に書き込めませんでした",
      needsAttention: true,
    });
  renderCard(relay);
  expect(await screen.findByText("最後に成功した日時：2026年12月8日 3:00")).toBeInTheDocument();

  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "失敗の理由：R2 に書き込めませんでした",
  );
});

test("説明は、データベースの行だけを保存し、画像のファイルは含まないと書く", () => {
  renderCard(null);
  expect(
    screen.getByText(
      "中継役が毎日3:00（日本時間）に、データベースの全行を暗号化して保存します。画像のファイルは含みません。",
    ),
  ).toBeInTheDocument();
});

test("問い合わせ直しに失敗しても、前に確かめた警告は消さず、確かめられなかったことを添える", async () => {
  const relay = fakeSigningRelay();
  relay.backupStatus
    .mockResolvedValueOnce({
      lastSuccessAt: "2026-12-06T18:00:04.000Z",
      lastFailureAt: "2026-12-07T18:00:09.000Z",
      lastError: "R2 に書き込めませんでした",
      needsAttention: true,
    })
    .mockRejectedValue(new RelayError("network_error", "中継役に接続できませんでした", 0));
  renderCard(relay);
  expect(await screen.findByRole("alert")).toHaveTextContent("R2 に書き込めませんでした");

  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(
    await screen.findByText("最新の状態を確かめられませんでした（前に確かめた結果を出しています）"),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("R2 に書き込めませんでした");
});

test("「もう一度確かめる」を押すと、問い合わせのあいだは読み込み中を出す", async () => {
  const relay = fakeSigningRelay();
  relay.backupStatus
    .mockRejectedValueOnce(new RelayError("network_error", "中継役に接続できませんでした", 0))
    .mockReturnValueOnce(new Promise(() => {}));
  renderCard(relay);
  await userEvent.click(await screen.findByRole("button", { name: "もう一度確かめる" }));
  expect(screen.getByLabelText("読み込み中")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "もう一度確かめる" })).not.toBeInTheDocument();
});

test("日時が読めない文字列でも画面は落ちず、そのまま出す", async () => {
  renderCard(
    relayWith({
      lastSuccessAt: "not-a-date",
      lastFailureAt: null,
      lastError: null,
      needsAttention: false,
    }),
  );
  expect(await screen.findByText("最後に成功した日時：not-a-date")).toBeInTheDocument();
});
