import { act, render, screen } from "@testing-library/react";
import { BarcodeScanner } from "./BarcodeScanner";

// 読み取りの仕組みの準備は、1回目は失敗し、2回目は成功する
const { createBarcodeReader } = vi.hoisted(() => ({
  createBarcodeReader: vi.fn<() => Promise<{ detect: () => Promise<string[]> }>>(),
}));
vi.mock("./barcodeReader", () => ({ createBarcodeReader }));

const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
});

test("読み取りの準備に失敗したら理由を出し、次に開いたときはやり直す", async () => {
  createBarcodeReader
    .mockRejectedValueOnce(new Error("wasm"))
    .mockResolvedValue({ detect: async () => [] });
  const first = render(<BarcodeScanner onDetected={vi.fn()} getStream={async () => stream} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("カメラを使えません");
  first.unmount();

  render(<BarcodeScanner onDetected={vi.fn()} getStream={async () => stream} />);
  await act(async () => {});
  expect(createBarcodeReader).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
