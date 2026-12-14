import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { deferred, fakeSettingsApi, SettingsProviders } from "@/test/settingsProviders";
import { resolveSourcePriority } from "@/settings/SettingsApiContext";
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

test("保存中に設定画面を開き直しても、保存前の順を読み直さない（登録・取り込みで探す順も戻らない）", async () => {
  const { api, state } = fakeSettingsApi();
  const save = deferred();
  api.saveSourcePriority.mockImplementation(async (order: SourceId[]) => {
    await save.promise;
    state.sourcePriority = [...order];
  });
  // 登録画面・取り込みと同じ QueryClient で探す順を決めるため、QueryClient を受け取っておく
  let queryClient!: QueryClient;
  function Probe() {
    queryClient = useQueryClient();
    return null;
  }
  const view = render(
    <SettingsProviders settingsApi={api}>
      <Probe />
      <SourcePriorityCard />
    </SettingsProviders>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "楽天ブックスを下へ" }));
  expect(api.saveSourcePriority).toHaveBeenCalledWith(["yahoo", "rakuten", "igdb"]);
  expect(api.fetchSourcePriority).toHaveBeenCalledTimes(1);

  // 保存が終わる前に、設定画面を離れて開き直す
  view.rerender(
    <SettingsProviders settingsApi={api}>
      <Probe />
    </SettingsProviders>,
  );
  view.rerender(
    <SettingsProviders settingsApi={api}>
      <Probe />
      <SourcePriorityCard />
    </SettingsProviders>,
  );
  // 保存前の順を読み直して、並べ替えた順を上書きしない（読み直していれば、ここで読み終わっている）
  await act(() => new Promise((r) => setTimeout(r, 0)));
  expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "楽天ブックス", "IGDB"]);
  expect(api.fetchSourcePriority).toHaveBeenCalledTimes(1);
  // 登録画面（60秒）・取り込み（0秒）で探す順も、並べ替えた順のまま
  for (const maxAge of [60_000, 0]) {
    await expect(resolveSourcePriority(queryClient, api, "user-1", maxAge)).resolves.toEqual([
      "yahoo",
      "rakuten",
      "igdb",
    ]);
  }

  // 保存が終わったら読み直す
  save.resolve();
  await waitFor(() => expect(api.fetchSourcePriority).toHaveBeenCalledTimes(2));
  expect(names(await rowNames())).toEqual(["Yahoo!ショッピング", "楽天ブックス", "IGDB"]);
});
