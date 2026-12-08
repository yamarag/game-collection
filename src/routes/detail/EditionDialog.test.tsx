import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { platforms } from "@/collection/testHelpers";
import type { Edition } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import { NO_RELAY } from "./imageEdits";
import { EditionDialog, parseJan } from "./EditionDialog";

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

const noImage = {
  savedKey: null,
  savedUrl: undefined,
  otherEditionHasImage: false,
  isCover: false,
};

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
        image={noImage}
        canUpload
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

  expect(onSave).toHaveBeenCalledWith(
    { platformId: "ps4", editionName: null, jan: null },
    null,
    null,
  );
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
      image={noImage}
      canUpload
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

const input = { platformId: "sw", editionName: "通常版", jan: "4902370551234" };
const withImage = {
  savedKey: "cover-e1",
  savedUrl: "https://r2.test/cover-e1",
  otherEditionHasImage: false,
  isCover: false,
};

function renderEdit(
  image: typeof withImage,
  { canUpload = true, onSave = vi.fn(async () => {}) } = {},
) {
  render(
    <EditionDialog
      open
      onOpenChange={() => {}}
      mode="edit"
      initial={{ ...edition, imageKey: image.savedKey }}
      platforms={platforms}
      image={image}
      canUpload={canUpload}
      onSave={onSave}
    />,
  );
  return { onSave, dialog: screen.getByRole("dialog", { name: "版を直す" }) };
}

test("版を直すと、パッケージ画像の見本に今の画像を出し、変えずに保存すると saved を送る", async () => {
  const { onSave, dialog } = renderEdit(withImage);
  expect(within(dialog).getByRole("img", { name: "パッケージ画像" })).toHaveAttribute(
    "src",
    "https://r2.test/cover-e1",
  );
  // ほかの版に画像がないので、代表画像のチェックは出ない
  expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(onSave).toHaveBeenCalledWith(input, { kind: "saved" }, null);
});

test("画像なしで保存すると cover に null を送り、代表画像のチェックは消える", async () => {
  const user = userEvent.setup();
  const { onSave, dialog } = renderEdit({ ...withImage, otherEditionHasImage: true });
  expect(
    within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" }),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "画像なし" }));
  expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(onSave).toHaveBeenCalledWith(input, null, null);
});

test("ファイルを選ぶと元の画像に戻すが出て、押すと今の画像に戻る", async () => {
  const user = userEvent.setup();
  const { onSave, dialog } = renderEdit(withImage);
  expect(within(dialog).queryByRole("button", { name: "元の画像に戻す" })).not.toBeInTheDocument();
  const file = new File(["x"], "new.png", { type: "image/png" });
  await user.upload(within(dialog).getByLabelText("パッケージ画像のファイル"), file);
  await user.click(within(dialog).getByRole("button", { name: "元の画像に戻す" }));
  expect(within(dialog).queryByRole("button", { name: "元の画像に戻す" })).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(onSave).toHaveBeenCalledWith(input, { kind: "saved" }, null);
});

test("新しいファイルを選んで保存すると、その画像を送る", async () => {
  const user = userEvent.setup();
  const { onSave, dialog } = renderEdit(withImage);
  const file = new File(["x"], "new.png", { type: "image/png" });
  await user.upload(within(dialog).getByLabelText("パッケージ画像のファイル"), file);
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(onSave).toHaveBeenCalledWith(input, { kind: "file", file }, null);
});

test("ほかの版に画像があると代表画像のチェックを出し、代表ならチェックが入り、外すと false を送る", async () => {
  const user = userEvent.setup();
  const { onSave, dialog } = renderEdit({
    ...withImage,
    otherEditionHasImage: true,
    isCover: true,
  });
  const check = within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" });
  expect(check).toBeChecked();
  await user.click(check);
  await user.click(within(dialog).getByRole("button", { name: "保存" }));
  expect(onSave).toHaveBeenCalledWith(input, { kind: "saved" }, false);
});

test("代表でない版は、チェックなしで出る", () => {
  const { dialog } = renderEdit({ ...withImage, otherEditionHasImage: true });
  expect(within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" })).not.toBeChecked();
});

test("中継役がないと、画像の欄に理由を出して押せない", () => {
  const { dialog } = renderEdit(withImage, { canUpload: false });
  expect(within(dialog).getByText(NO_RELAY)).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "ファイルを選ぶ" })).toBeDisabled();
});

test("中継役がないと、代表画像のチェックも押せない", () => {
  const { dialog } = renderEdit({ ...withImage, otherEditionHasImage: true }, { canUpload: false });
  expect(within(dialog).getByRole("checkbox", { name: "作品の代表画像にする" })).toBeDisabled();
});
