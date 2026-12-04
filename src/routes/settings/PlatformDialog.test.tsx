import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { platforms } from "@/collection/testHelpers";
import type { Platform } from "@/collection/types";
import { Toaster } from "@/components/ui/sonner";
import { PlatformDialog } from "./PlatformDialog";

afterEach(() => toast.dismiss());

// testHelpers の sw は、機種マスターの初期値と同じ名前「Nintendo Switch」
const switchDefault: Platform = platforms.find((p) => p.id === "sw")!;
const all = platforms;

function renderDialog(
  props: Partial<Parameters<typeof PlatformDialog>[0]> = {},
  onSubmit = vi.fn(async () => {}),
) {
  const onOpenChange = vi.fn();
  render(
    <>
      <PlatformDialog
        mode="add"
        platforms={all}
        open
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        {...props}
      />
      <Toaster />
    </>,
  );
  return { onSubmit, onOpenChange };
}

const nameBox = () => screen.getByRole("textbox", { name: "名前" });
const labelBox = () => screen.getByRole("textbox", { name: /略称/ });

test("追加：入れた名前・略称・色で onSubmit を呼んで閉じる", async () => {
  const { onSubmit, onOpenChange } = renderDialog();
  expect(screen.getByRole("heading", { name: "機種を追加" })).toBeInTheDocument();
  expect(screen.getByText("追加した機種は、いちばん下に入ります。")).toBeInTheDocument();
  await userEvent.type(nameBox(), "メガCD");
  await userEvent.type(labelBox(), "MCD");
  await userEvent.click(screen.getByRole("radio", { name: "マゼンタ" }));
  await userEvent.click(screen.getByRole("button", { name: "追加" }));
  expect(onSubmit).toHaveBeenCalledWith({ name: "メガCD", shortLabel: "MCD", color: "magenta" });
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

test("追加の色の初期値は灰で、空の名前で保存するとエラーを出して onSubmit を呼ばない", async () => {
  const { onSubmit } = renderDialog();
  expect(screen.getByRole("radio", { name: "灰" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("button", { name: "追加" }));
  expect(screen.getByText("名前を入れてください")).toBeInTheDocument();
  expect(screen.getByText("略称を入れてください")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
});

test("同じ名前ならエラー「同じ名前の機種がすでにあります」で、onSubmit を呼ばない", async () => {
  const { onSubmit } = renderDialog();
  await userEvent.type(nameBox(), " PlayStation 4 ");
  expect(screen.getByText("同じ名前の機種がすでにあります")).toBeInTheDocument();
  expect(nameBox()).toHaveAttribute("aria-invalid", "true");
  await userEvent.type(labelBox(), "PS4");
  await userEvent.click(screen.getByRole("button", { name: "追加" }));
  expect(onSubmit).not.toHaveBeenCalled();
});

test("編集：今の値が入っていて、名前を変えずに保存できる", async () => {
  const onSubmit = vi.fn(async () => {});
  renderDialog({ mode: "edit", platform: platforms[2] }, onSubmit);
  expect(screen.getByRole("heading", { name: "機種を編集" })).toBeInTheDocument();
  expect(nameBox()).toHaveValue("PlayStation 4");
  expect(screen.getByRole("radio", { name: "青" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("button", { name: "保存" }));
  expect(onSubmit).toHaveBeenCalledWith({
    name: "PlayStation 4",
    shortLabel: "PS4",
    color: "blue",
  });
});

test("初期値の名前を変えると注意が出て、元の名前に戻すと消える", async () => {
  renderDialog({ mode: "edit", platform: switchDefault });
  expect(screen.queryByRole("note")).not.toBeInTheDocument();
  await userEvent.clear(nameBox());
  await userEvent.type(nameBox(), "Switch");
  expect(screen.getByRole("note")).toHaveTextContent(
    "「Nintendo Switch」は、取得元が返す機種名と自動で対応づけている名前です。",
  );
  await userEvent.clear(nameBox());
  await userEvent.type(nameBox(), "Nintendo Switch");
  expect(screen.queryByRole("note")).not.toBeInTheDocument();
});

test("自分で追加した機種の名前を変えても注意は出ない", async () => {
  renderDialog({ mode: "edit", platform: platforms[0] }); // "Steam"（初期値の名前ではない）
  await userEvent.type(nameBox(), "2");
  expect(screen.queryByRole("note")).not.toBeInTheDocument();
});

test("略称の文字数を「n / 6」で出し、7文字ならエラー", async () => {
  renderDialog();
  expect(screen.getByText("0 / 6")).toBeInTheDocument();
  await userEvent.type(labelBox(), "ABCDEFG");
  expect(screen.getByText("7 / 6")).toBeInTheDocument();
  expect(screen.getByText("略称は6文字までです")).toBeInTheDocument();
});

test("色を選ぶと見本のバッジの色が変わり、選んだ色の名前を出す", async () => {
  renderDialog();
  await userEvent.type(labelBox(), "MCD");
  const preview = screen.getByTestId("platform-preview");
  await userEvent.click(screen.getByRole("radio", { name: "水色" }));
  expect(within(preview).getByText("MCD").getAttribute("style")).toContain("var(--pf-aqua)");
  expect(screen.getByTestId("color-name")).toHaveTextContent("水色");
});

test("色は矢印キーで選び直せる", async () => {
  renderDialog();
  screen.getByRole("radio", { name: "灰" }).focus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(screen.getByRole("radio", { name: "マゼンタ" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("radio", { name: "マゼンタ" })).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  expect(screen.getByRole("radio", { name: "赤" })).toHaveAttribute("aria-checked", "true");
});

test("onSubmit が失敗したらダイアログを閉じずにエラーを出す", async () => {
  const onSubmit = vi.fn(async () => {
    throw new Error("同じ名前の機種がすでにあります");
  });
  const { onOpenChange } = renderDialog({}, onSubmit);
  await userEvent.type(nameBox(), "新しい機種");
  await userEvent.type(labelBox(), "NEW");
  await userEvent.click(screen.getByRole("button", { name: "追加" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("同じ名前の機種がすでにあります");
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
});
