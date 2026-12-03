import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { work } from "@/collection/testHelpers";
import type { Work } from "@/collection/types";
import { MoveEditionDialog } from "./MoveEditionDialog";

const works: Work[] = [
  work("w1", "星のレーサー", [{ pf: "sw", copies: 1 }]),
  work("w2", "ドラゴンの冒険", [{ pf: "sw", copies: 1 }]),
  work("w3", "ドラゴンの冒険2", [{ pf: "sw", copies: 1 }]),
  work("w4", "持っていない", [{ pf: "sw", copies: 0 }]),
];

function setup(leavesWork = false) {
  const onMove = vi.fn(async () => {});
  render(
    <MoveEditionDialog
      open
      onOpenChange={() => {}}
      works={works}
      currentWorkId="w1"
      leavesWork={leavesWork}
      onMove={onMove}
    />,
  );
  return { onMove, dialog: screen.getByRole("dialog", { name: "別の作品へ移す" }) };
}

test("移し先の候補に今の作品は出ず、ひらがなで探せる", async () => {
  const user = userEvent.setup();
  const { dialog } = setup();
  const search = within(dialog).getByRole("textbox", { name: "移し先の作品" });

  await user.type(search, "ほし");
  expect(within(dialog).queryByRole("button", { name: "星のレーサー" })).toBeNull();

  await user.clear(search);
  await user.type(search, "どらごん");
  expect(within(dialog).getByRole("button", { name: "ドラゴンの冒険" })).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "ドラゴンの冒険2" })).toBeInTheDocument();

  await user.clear(search);
  await user.type(search, "レーサー");
  expect(within(dialog).queryByRole("button", { name: "星のレーサー" })).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "持っていない" })).toBeNull();
});

test("候補は最大8件", async () => {
  const user = userEvent.setup();
  const many = Array.from({ length: 12 }, (_, i) =>
    work(`x${i}`, `ゲーム${i}`, [{ pf: "sw", copies: 1 }]),
  );
  render(
    <MoveEditionDialog
      open
      onOpenChange={() => {}}
      works={many}
      currentWorkId="none"
      leavesWork={false}
      onMove={async () => {}}
    />,
  );
  expect(screen.getAllByRole("button", { name: /^ゲーム/ })).toHaveLength(8);
  await user.type(screen.getByRole("textbox", { name: "移し先の作品" }), "ゲーム");
  expect(screen.getAllByRole("button", { name: /^ゲーム/ })).toHaveLength(8);
});

test("候補を選んで移すと、その作品のIDで onMove を呼ぶ", async () => {
  const user = userEvent.setup();
  const { onMove, dialog } = setup();
  const move = within(dialog).getByRole("button", { name: "移す" });
  expect(move).toBeDisabled();
  await user.type(within(dialog).getByRole("textbox", { name: "移し先の作品" }), "ドラゴン");
  await user.click(within(dialog).getByRole("button", { name: "ドラゴンの冒険2" }));
  await user.click(move);
  expect(onMove).toHaveBeenCalledWith("w3");
});

test("新しい作品として独立させると onMove(null) を呼ぶ", async () => {
  const user = userEvent.setup();
  const { onMove, dialog } = setup();
  await user.click(within(dialog).getByRole("button", { name: "新しい作品として独立させる" }));
  await waitFor(() => expect(onMove).toHaveBeenCalledWith(null));
});

test("版が1つだけの作品では、移すと作品が消えると出す", () => {
  const { dialog } = setup(true);
  expect(within(dialog).getByText("移すと、この作品は消えます。")).toBeInTheDocument();
});

test("版が残る作品では、消える注意の代わりに残るとヒントを出す", () => {
  const { dialog } = setup(false);
  expect(within(dialog).queryByText("移すと、この作品は消えます。")).toBeNull();
  expect(within(dialog).getByText("ほかの版はこの作品に残ります。")).toBeInTheDocument();
});

test("何も入れなくても、移せる作品が最大8件まで出る", () => {
  const { dialog } = setup();
  expect(within(dialog).getAllByRole("button", { name: /^ドラゴン/ })).toHaveLength(2);
  expect(within(dialog).queryByRole("button", { name: "星のレーサー" })).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "持っていない" })).toBeNull();
});

test("選んだあと検索で候補が消えたら、移すを押せなくなる", async () => {
  const user = userEvent.setup();
  const { dialog } = setup();
  await user.click(within(dialog).getByRole("button", { name: "ドラゴンの冒険" }));
  const move = within(dialog).getByRole("button", { name: "移す" });
  expect(move).toBeEnabled();
  await user.type(within(dialog).getByRole("textbox", { name: "移し先の作品" }), "ぜんぜんちがう");
  expect(move).toBeDisabled();
});

test("候補は数字を数として並べる（作品2が作品10より前）", () => {
  render(
    <MoveEditionDialog
      open
      onOpenChange={() => {}}
      works={[
        work("w1", "今の作品", [{ pf: "sw", copies: 1 }]),
        work("w10", "作品10", [{ pf: "sw", copies: 1 }]),
        work("w2", "作品2", [{ pf: "sw", copies: 1 }]),
      ]}
      currentWorkId="w1"
      leavesWork={false}
      onMove={async () => {}}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "別の作品へ移す" });
  const titles = within(dialog)
    .getAllByRole("button", { name: /^作品/ })
    .map((b) => b.textContent);
  expect(titles).toEqual(["作品2", "作品10"]);
});
