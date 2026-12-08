import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PhotoPicker } from "./PhotoPicker";

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
});

describe("PhotoPicker", () => {
  it("保存済みを先に、新しい写真を後に、通し番号で並べる", async () => {
    const onRemoveSaved = vi.fn();
    render(
      <PhotoPicker
        value={[file("new.jpg")]}
        onChange={() => {}}
        max={5}
        disabledReason={null}
        saved={[
          { id: "ph1", url: "https://signed.test/1" },
          { id: "ph2", url: "https://signed.test/2" },
        ]}
        onRemoveSaved={onRemoveSaved}
      />,
    );
    expect(screen.getByRole("group", { name: "写真（3/5）" })).toBeInTheDocument();
    expect(screen.getByAltText("写真1")).toHaveAttribute("src", "https://signed.test/1");
    expect(screen.getByAltText("写真2")).toHaveAttribute("src", "https://signed.test/2");
    expect(screen.getByAltText("写真3")).toHaveAttribute("src", "blob:test");
    await userEvent.click(screen.getByRole("button", { name: "写真1を外す" }));
    expect(onRemoveSaved).toHaveBeenCalledWith("ph1");
  });

  it("保存済みと新しい写真の合計で上限を数える", async () => {
    const onChange = vi.fn();
    render(
      <PhotoPicker
        value={[]}
        onChange={onChange}
        max={5}
        disabledReason={null}
        saved={[1, 2, 3, 4].map((n) => ({ id: `ph${n}`, url: `https://signed.test/${n}` }))}
        onRemoveSaved={() => {}}
      />,
    );
    await userEvent.upload(screen.getByLabelText("写真を選ぶ"), [file("a.jpg"), file("b.jpg")]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toHaveLength(1);
    expect(screen.getByText("写真は5枚までです")).toBeInTheDocument();
  });

  it("保存済みの url が未定でも、枠と外すボタンを出す", async () => {
    const onRemoveSaved = vi.fn();
    render(
      <PhotoPicker
        value={[]}
        onChange={() => {}}
        max={5}
        disabledReason={null}
        saved={[{ id: "ph1", url: undefined }]}
        onRemoveSaved={onRemoveSaved}
      />,
    );
    expect(screen.queryByAltText("写真1")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "写真1を外す" }));
    expect(onRemoveSaved).toHaveBeenCalledWith("ph1");
  });

  it("disabledReason があると、保存済みの外すボタンは押せず、理由が出る", () => {
    render(
      <PhotoPicker
        value={[]}
        onChange={() => {}}
        max={5}
        disabledReason="保存中です"
        saved={[{ id: "ph1", url: "https://signed.test/1" }]}
        onRemoveSaved={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "写真1を外す" })).toBeDisabled();
    expect(screen.getByText("保存中です")).toBeInTheDocument();
  });

  it("disabledReason があると、新しく選んだ写真の外すボタンも押せない", () => {
    render(
      <PhotoPicker
        value={[file("a.jpg")]}
        onChange={() => {}}
        max={5}
        disabledReason="保存中です"
        saved={[{ id: "ph1", url: "https://signed.test/1" }]}
        onRemoveSaved={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: "写真2を外す" })).toBeDisabled();
  });

  it("saved を渡さないと今までどおり", () => {
    render(
      <PhotoPicker value={[file("a.jpg")]} onChange={() => {}} max={5} disabledReason={null} />,
    );
    expect(screen.getByRole("group", { name: "写真（1/5）" })).toBeInTheDocument();
    expect(screen.getByAltText("写真1")).toHaveAttribute("src", "blob:test");
  });
});
