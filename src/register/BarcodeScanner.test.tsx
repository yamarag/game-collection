import { act, render, screen } from "@testing-library/react";
import type { BarcodeReader } from "./barcodeReader";
import { BarcodeScanner } from "./BarcodeScanner";

function fakeStream() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { stream, stop };
}

// detect が呼ばれるたびに results の値を順に返す
function fakeReader(results: string[][]) {
  let i = 0;
  const detect = vi.fn(async () => results[Math.min(i++, results.length - 1)]);
  return { reader: Promise.resolve<BarcodeReader>({ detect }), detect };
}

beforeEach(() => {
  vi.useFakeTimers();
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
});
afterEach(() => vi.useRealTimers());

test("同じ値を2回続けて読めたら onDetected を呼び、カメラを止める", async () => {
  const { stream, stop } = fakeStream();
  const { reader } = fakeReader([[], ["4902370548495"], ["4902370548495"]]);
  const onDetected = vi.fn();
  render(<BarcodeScanner onDetected={onDetected} reader={reader} getStream={async () => stream} />);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(onDetected).toHaveBeenCalledTimes(1);
  expect(onDetected).toHaveBeenCalledWith("4902370548495");
  expect(stop).toHaveBeenCalled();
});

test("1回だけ読めた値では呼ばない", async () => {
  const { stream } = fakeStream();
  const { reader } = fakeReader([["4902370548495"], ["4902370548488"], []]);
  const onDetected = vi.fn();
  render(<BarcodeScanner onDetected={onDetected} reader={reader} getStream={async () => stream} />);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(onDetected).not.toHaveBeenCalled();
});

test("画面から外れたらカメラを止める", async () => {
  const { stream, stop } = fakeStream();
  const { reader } = fakeReader([[]]);
  const { unmount } = render(
    <BarcodeScanner onDetected={vi.fn()} reader={reader} getStream={async () => stream} />,
  );
  await act(() => vi.advanceTimersByTimeAsync(300));
  unmount();
  expect(stop).toHaveBeenCalled();
});

test("カメラを使えないと案内を出す", async () => {
  const { reader } = fakeReader([[]]);
  render(
    <BarcodeScanner
      onDetected={vi.fn()}
      reader={reader}
      getStream={async () => {
        throw new DOMException("denied", "NotAllowedError");
      }}
    />,
  );
  await act(() => vi.advanceTimersByTimeAsync(10));
  expect(screen.getByRole("alert")).toHaveTextContent("カメラを使えません。番号で探してください。");
});
