import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { collection, platforms, work } from "@/collection/testHelpers";
import {
  deferred,
  fakeCollectionApi,
  fakeSettingsApi,
  SettingsProviders,
} from "@/test/settingsProviders";
import { PlatformsCard } from "./PlatformsCard";

afterEach(() => toast.dismiss());

// 並び順：sw(1) ps4(2) steam(3)
function setup() {
  const data = collection([
    work("w1", "A", [
      { pf: "sw", copies: 2 },
      { pf: "ps4", copies: 1 },
    ]),
  ]);
  const settings = fakeSettingsApi();
  const coll = fakeCollectionApi(data);
  // 並べ替えを保存したら、次の読み込みで新しい順を返す
  settings.api.reorderPlatforms.mockImplementation(async (ids: string[]) => {
    coll.state.collection = {
      ...coll.state.collection,
      platforms: coll.state.collection.platforms.map((p) => ({
        ...p,
        sortOrder: ids.indexOf(p.id) + 1,
      })),
    };
  });
  render(
    <SettingsProviders settingsApi={settings.api} collectionApi={coll.api}>
      <PlatformsCard />
    </SettingsProviders>,
  );
  return { settings, coll };
}

// ダイアログが開いている間は一覧が aria-hidden になり名前で探せないので、機種の一覧の中の行を直接探す
async function rows() {
  const items = await screen.findAllByRole("listitem", { hidden: true });
  return items.filter((li) => li.closest('ol[aria-label="機種"]'));
}
const rowNames = async () =>
  (await rows()).map((r) => platforms.find((p) => r.textContent?.includes(p.name))?.name);

test("機種を並び順に、バッジ・名前・使っている数で並べる", async () => {
  setup();
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["Nintendo Switch", "PlayStation 4", "Steam"]),
  );
  const [sw, ps4, steam] = await rows();
  expect(within(sw).getByText("Switch")).toBeInTheDocument(); // 略称のバッジ
  expect(sw).toHaveTextContent("ソフト 2本");
  expect(ps4).toHaveTextContent("ソフト 1本");
  expect(steam).toHaveTextContent("まだ使っていません");
});

test("「下へ」で reorderPlatforms に新しい ID の並びを渡す", async () => {
  const { settings } = setup();
  await userEvent.click(await screen.findByRole("button", { name: "Nintendo Switchを下へ" }));
  expect(settings.api.reorderPlatforms).toHaveBeenCalledWith(["ps4", "sw", "steam"]);
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["PlayStation 4", "Nintendo Switch", "Steam"]),
  );
});

test("続けて押すと reorderPlatforms は1つずつ順に呼ばれ、最後の並びが残る", async () => {
  const { settings } = setup();
  const pending: ReturnType<typeof deferred<void>>[] = [];
  const save = settings.api.reorderPlatforms.getMockImplementation()!;
  settings.api.reorderPlatforms.mockImplementation((ids: string[]) => {
    const d = deferred<void>();
    pending.push(d);
    return d.promise.then(() => save(ids));
  });
  await userEvent.click(await screen.findByRole("button", { name: "Nintendo Switchを下へ" }));
  await userEvent.click(screen.getByRole("button", { name: "Nintendo Switchを下へ" }));
  expect(settings.api.reorderPlatforms).toHaveBeenCalledTimes(1);
  pending[0].resolve();
  await waitFor(() => expect(settings.api.reorderPlatforms).toHaveBeenCalledTimes(2));
  expect(settings.api.reorderPlatforms).toHaveBeenLastCalledWith(["ps4", "steam", "sw"]);
  expect(await rowNames()).toEqual(["PlayStation 4", "Steam", "Nintendo Switch"]);
  pending[1].resolve();
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["PlayStation 4", "Steam", "Nintendo Switch"]),
  );
});

test("並べ替えの保存に失敗したらトーストを出し、取り直した順に戻す", async () => {
  const { settings } = setup();
  settings.api.reorderPlatforms.mockRejectedValueOnce(
    new Error(
      "対象が見つかりません。ほかの画面で変わった可能性があります。読み込み直してください。",
    ),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Nintendo Switchを下へ" }));
  expect(await screen.findByText(/読み込み直してください/)).toBeInTheDocument();
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["Nintendo Switch", "PlayStation 4", "Steam"]),
  );
});

test("「機種を追加」で入れた機種は addPlatform(入力, 最大の sortOrder＋1) で保存する", async () => {
  const { settings, coll } = setup();
  await userEvent.click(await screen.findByRole("button", { name: "機種を追加" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByRole("textbox", { name: "名前" }), "メガCD");
  await userEvent.type(within(dialog).getByRole("textbox", { name: /略称/ }), "MCD");
  await userEvent.click(within(dialog).getByRole("button", { name: "追加" }));
  expect(settings.api.addPlatform).toHaveBeenCalledWith(
    { name: "メガCD", shortLabel: "MCD", color: "gray" },
    4,
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  // 一覧などのバッジにも効くよう、所持品を読み直す
  await waitFor(() => expect(coll.api.fetchCollection).toHaveBeenCalledTimes(2));
});

test("「編集」で開いたダイアログの保存は updatePlatform(id, 入力)", async () => {
  const { settings } = setup();
  await userEvent.click(await screen.findByRole("button", { name: "PlayStation 4を編集" }));
  const dialog = await screen.findByRole("dialog");
  const label = within(dialog).getByRole("textbox", { name: /略称/ });
  await userEvent.clear(label);
  await userEvent.type(label, "P4");
  await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(settings.api.updatePlatform).toHaveBeenCalledWith("ps4", {
    name: "PlayStation 4",
    shortLabel: "P4",
    color: "blue",
  });
});

// 並べ替えの保存を手で終わらせられるようにする
function holdReorder(settings: ReturnType<typeof setup>["settings"]) {
  const pending: ReturnType<typeof deferred<void>>[] = [];
  const save = settings.api.reorderPlatforms.getMockImplementation()!;
  settings.api.reorderPlatforms.mockImplementation((ids: string[]) => {
    const d = deferred<void>();
    pending.push(d);
    return d.promise.then(() => save(ids));
  });
  return pending;
}

test("並べ替えの保存中に追加しても、追加は並べ替えが終わってから送る", async () => {
  const { settings } = setup();
  const pending = holdReorder(settings);
  await userEvent.click(await screen.findByRole("button", { name: "Nintendo Switchを下へ" }));
  await userEvent.click(screen.getByRole("button", { name: "機種を追加" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByRole("textbox", { name: "名前" }), "メガCD");
  await userEvent.type(within(dialog).getByRole("textbox", { name: /略称/ }), "MCD");
  await userEvent.click(within(dialog).getByRole("button", { name: "追加" }));
  expect(settings.api.addPlatform).not.toHaveBeenCalled();
  pending[0].resolve();
  await waitFor(() => expect(settings.api.addPlatform).toHaveBeenCalledTimes(1));
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["PlayStation 4", "Nintendo Switch", "Steam"]),
  );
});

test("並べ替えの保存中に編集しても、編集の後の読み直しで並びが戻らない", async () => {
  const { settings, coll } = setup();
  const pending = holdReorder(settings);
  await userEvent.click(await screen.findByRole("button", { name: "Nintendo Switchを下へ" }));
  await userEvent.click(screen.getByRole("button", { name: "Steamを編集" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));
  // 編集は並べ替えの後に送るので、まだ呼ばれず、読み直しも起きない
  expect(settings.api.updatePlatform).not.toHaveBeenCalled();
  expect(coll.api.fetchCollection).toHaveBeenCalledTimes(1);
  expect(await rowNames()).toEqual(["PlayStation 4", "Nintendo Switch", "Steam"]);
  pending[0].resolve();
  await waitFor(() => expect(settings.api.updatePlatform).toHaveBeenCalledTimes(1));
  await waitFor(async () =>
    expect(await rowNames()).toEqual(["PlayStation 4", "Nintendo Switch", "Steam"]),
  );
});
