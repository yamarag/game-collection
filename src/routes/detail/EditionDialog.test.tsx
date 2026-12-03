import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { platforms } from "@/collection/testHelpers";
import type { Edition } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import { EditionDialog, parseJan } from "./EditionDialog";

// jsdom には Radix の Select が使うポインター関連の関数がない
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => toast.dismiss());

test.each([
  ["0123456789012", "0123456789012"],
  [" 49023705 ", "49023705"],
  ["", null],
])("JAN %s は保存できる", (t, jan) => {
  expect(parseJan(t)).toEqual({ ok: true, jan });
});

test.each(["012345678901", "49O2370551234", "1234-5678"])("JAN %s は拒否する", (t) => {
  expect(parseJan(t)).toEqual({ ok: false, message: "JANは8桁か13桁の数字で入れてください" });
});

const edition: Edition = {
  id: "e1",
  workId: "w1",
  platformId: "sw",
  editionName: "通常版",
  jan: "4902370551234",
  copies: [],
};

test("版を直すと、機種・版の名前・JANを送る。名前を空にすると null", async () => {
  const user = userEvent.setup();
  const onSave = vi.fn(async () => {});
  render(
    <>
      <EditionDialog
        open
        onOpenChange={() => {}}
        mode="edit"
        initial={edition}
        platforms={platforms}
        onSave={onSave}
      />
      <Toaster />
    </>,
  );
  const dialog = screen.getByRole("dialog", { name: "版を直す" });
  expect(within(dialog).getByRole("combobox", { name: "機種" })).toHaveTextContent(
    "Nintendo Switch",
  );
  expect(within(dialog).getByRole("textbox", { name: "版の名前" })).toHaveValue("通常版");
  expect(within(dialog).getByRole("textbox", { name: "JAN" })).toHaveValue("4902370551234");

  await user.clear(within(dialog).getByRole("textbox", { name: "版の名前" }));
  await user.clear(within(dialog).getByRole("textbox", { name: "JAN" }));
  await user.click(within(dialog).getByRole("combobox", { name: "機種" }));
  await user.click(await screen.findByRole("option", { name: "PlayStation 4" }));
  await user.click(within(dialog).getByRole("button", { name: "保存" }));

  expect(onSave).toHaveBeenCalledWith({ platformId: "ps4", editionName: null, jan: null });
  expect(await screen.findByText("保存しました")).toBeInTheDocument();
});

test("JANが不正なら保存を押せず、理由を出す", async () => {
  const user = userEvent.setup();
  render(
    <EditionDialog
      open
      onOpenChange={() => {}}
      mode="edit"
      initial={edition}
      platforms={platforms}
      onSave={async () => {}}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "版を直す" });
  await user.type(within(dialog).getByRole("textbox", { name: "JAN" }), "1");
  expect(within(dialog).getByText("JANは8桁か13桁の数字で入れてください")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "保存" })).toBeDisabled();
});

test("別の機種の版を追加すると、版と1本目をまとめて送る", async () => {
  const user = userEvent.setup();
  const onSave = vi.fn(async () => {});
  const onOpenChange = vi.fn();
  render(
    <EditionDialog
      open
      onOpenChange={onOpenChange}
      mode="add"
      platforms={platforms}
      onSave={onSave}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "別の機種の版を追加" });
  const save = within(dialog).getByRole("button", { name: "保存" });
  expect(save).toBeDisabled();

  await user.click(within(dialog).getByRole("combobox", { name: "機種" }));
  const options = await screen.findAllByRole("option");
  expect(options.map((o) => o.textContent)).toEqual(["Nintendo Switch", "PlayStation 4", "Steam"]);
  await user.click(screen.getByRole("option", { name: "Steam" }));
  expect(save).toBeDisabled(); // 1本目の状態がまだ

  await user.type(within(dialog).getByRole("textbox", { name: "版の名前" }), "  限定版 ");
  await user.click(within(dialog).getByRole("radio", { name: "ダウンロード" }));
  await user.type(within(dialog).getByRole("textbox", { name: "メモ" }), "セール");
  await user.click(save);

  expect(onSave).toHaveBeenCalledWith(
    { platformId: "steam", editionName: "限定版", jan: null },
    { format: "download", memo: "セール" },
  );
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});
