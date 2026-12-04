import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { deferred, fakeSettingsApi, SettingsProviders } from "@/test/settingsProviders";
import type { SourceId } from "@/settings/sources";
import { SourcePriorityCard } from "./SourcePriorityCard";

function renderCard(api: ReturnType<typeof fakeSettingsApi>["api"]) {
  render(
    <SettingsProviders settingsApi={api}>
      <SourcePriorityCard />
    </SettingsProviders>,
  );
}

async function rowNames() {
  const list = await screen.findByRole("list", { name: "情報の取得元の順番" });
  return within(list)
    .getAllByRole("listitem")
    .map((li) => li.textContent ?? "");
}

const names = (texts: string[]) =>
  texts.map((t) => ["楽天ブックス", "Yahoo!ショッピング", "IGDB"].find((n) => t.includes(n)));

test("保存されている順に並ぶ", async () => {
  renderCard(fakeSettingsApi(["yahoo", "rakuten", "igdb"]).api);
  await waitFor(async () =>
    expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "楽天ブックス", "IGDB"]),
  );
});

test("「下へ」で並べ替えて保存し、「保存しました」を出す", async () => {
  const { api } = fakeSettingsApi();
  renderCard(api);
  await userEvent.click(await screen.findByRole("button", { name: "楽天ブックスを下へ" }));
  expect(api.saveSourcePriority).toHaveBeenCalledWith(["yahoo", "rakuten", "igdb"]);
  // dnd-kit の読み上げ用の領域も role="status" なので、文から探す
  expect((await screen.findByText("保存しました")).closest("[role=status]")).not.toBeNull();
  expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "楽天ブックス", "IGDB"]);
});

test("続けて押すと、保存は1つずつ順に送り、最後の順が残る", async () => {
  const { api, state } = fakeSettingsApi();
  const pending: ReturnType<typeof deferred<void>>[] = [];
  api.saveSourcePriority.mockImplementation((order: SourceId[]) => {
    const d = deferred();
    pending.push(d);
    return d.promise.then(() => {
      state.sourcePriority = [...order];
    });
  });
  renderCard(api);
  await userEvent.click(await screen.findByRole("button", { name: "楽天ブックスを下へ" }));
  await userEvent.click(screen.getByRole("button", { name: "楽天ブックスを下へ" }));
  // 1回目が終わるまで、2回目は送らない
  expect(api.saveSourcePriority).toHaveBeenCalledTimes(1);
  expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "IGDB", "楽天ブックス"]);

  pending[0].resolve();
  await waitFor(() => expect(api.saveSourcePriority).toHaveBeenCalledTimes(2));
  // 1回目の後に取り直しても、画面は最後に動かした順のまま
  expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "IGDB", "楽天ブックス"]);
  expect(api.saveSourcePriority).toHaveBeenLastCalledWith(["yahoo", "igdb", "rakuten"]);

  pending[1].resolve();
  await waitFor(() => expect(state.sourcePriority).toEqual(["yahoo", "igdb", "rakuten"]));
  await waitFor(async () =>
    expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "IGDB", "楽天ブックス"]),
  );
});

test("保存に失敗したらトーストを出し、サーバーの順に戻す", async () => {
  const { api } = fakeSettingsApi();
  api.saveSourcePriority.mockRejectedValueOnce(new Error("保存できませんでした：通信できません"));
  renderCard(api);
  await userEvent.click(await screen.findByRole("button", { name: "楽天ブックスを下へ" }));
  expect(await screen.findByText("保存できませんでした：通信できません")).toBeInTheDocument();
  await waitFor(async () =>
    expect(names(await rowNames())).toEqual(["楽天ブックス", "Yahoo!ショッピング", "IGDB"]),
  );
  expect(screen.queryByText("保存しました")).not.toBeInTheDocument();
});

test("「初期の順に戻す」で初期の順を保存する。初期の順なら押せない", async () => {
  const { api } = fakeSettingsApi(["igdb", "yahoo", "rakuten"]);
  renderCard(api);
  const reset = await screen.findByRole("button", { name: "初期の順（楽天→Yahoo!→IGDB）に戻す" });
  await waitFor(() => expect(reset).toBeEnabled());
  await userEvent.click(reset);
  expect(api.saveSourcePriority).toHaveBeenCalledWith(["rakuten", "yahoo", "igdb"]);
  await waitFor(() => expect(reset).toBeDisabled());
});

test("読み込みが終わるまでは並べ替えられない（保存済みの順を初期の順で上書きしない）", async () => {
  const { api } = fakeSettingsApi(["igdb", "yahoo", "rakuten"]);
  const load = deferred<SourceId[]>();
  api.fetchSourcePriority.mockReturnValueOnce(load.promise);
  renderCard(api);
  expect(await screen.findByLabelText("読み込み中")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "楽天ブックスを下へ" })).not.toBeInTheDocument();
  load.resolve(["igdb", "yahoo", "rakuten"]);
  expect(await screen.findByRole("button", { name: "楽天ブックスを上へ" })).toBeEnabled();
  expect(api.saveSourcePriority).not.toHaveBeenCalled();
});
