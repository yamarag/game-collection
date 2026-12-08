import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CoverPicker } from "./CoverPicker";

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
});

describe("CoverPicker", () => {
  it("保存済みが選ばれているとき、見本は保存済みの画像で、画像なしを押せる", async () => {
    const onChange = vi.fn();
    render(
      <CoverPicker
        value={null}
        onChange={onChange}
        candidateUrl={null}
        disabled={false}
        saved={{ url: "https://signed.test/cover", selected: true, onSelect: vi.fn() }}
      />,
    );
    expect(screen.getByAltText("パッケージ画像")).toHaveAttribute(
      "src",
      "https://signed.test/cover",
    );
    expect(screen.queryByRole("button", { name: "元の画像に戻す" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "画像なし" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("保存済みが選ばれていないとき、元の画像に戻せる", async () => {
    const onSelect = vi.fn();
    render(
      <CoverPicker
        value={{ kind: "file", file: new File(["x"], "a.jpg", { type: "image/jpeg" }) }}
        onChange={() => {}}
        candidateUrl={null}
        disabled={false}
        saved={{ url: "https://signed.test/cover", selected: false, onSelect }}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "元の画像に戻す" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("saved を渡さないと、画像なしのとき「画像なし」は押せない", () => {
    render(<CoverPicker value={null} onChange={() => {}} candidateUrl={null} disabled={false} />);
    expect(screen.getByRole("button", { name: "画像なし" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "元の画像に戻す" })).not.toBeInTheDocument();
  });
});
