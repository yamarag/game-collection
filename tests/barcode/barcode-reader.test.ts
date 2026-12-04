// @vitest-environment node
// 見本画像を、本物の WebAssembly の読み取りで読む。wasm は node_modules から渡し、外部へ通信しない
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createBarcodeReader } from "../../src/register/barcodeReader";

// ponyfill は読み取った位置を DOMRectReadOnly で返す。ブラウザにはあるが Node にはないので、最小限を用意する
const g = globalThis as { DOMRectReadOnly?: unknown };
g.DOMRectReadOnly ??= class {
  constructor(
    readonly x = 0,
    readonly y = 0,
    readonly width = 0,
    readonly height = 0,
  ) {}
};

const toArrayBuffer = (b: Buffer) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const wasmBinary = toArrayBuffer(
  readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"),
);
const png = readFileSync("tests/fixtures/barcodes/ean13-4902370548495.png");

test("見本画像から JAN を読める", async () => {
  const reader = await createBarcodeReader({ wasmBinary });
  expect(await reader.detect(new Blob([png], { type: "image/png" }))).toEqual(["4902370548495"]);
});

test("バーコードのない画像では空", async () => {
  const reader = await createBarcodeReader({ wasmBinary });
  const blank = readFileSync("src-tauri/icons/32x32.png");
  expect(await reader.detect(new Blob([blank], { type: "image/png" }))).toEqual([]);
});

test("読み取りの仕組み（wasm）を読み込めなければ失敗を返し、次はやり直せる", async () => {
  await expect(createBarcodeReader({ wasmBinary: new ArrayBuffer(8) })).rejects.toThrow();
  const reader = await createBarcodeReader({ wasmBinary });
  expect(await reader.detect(new Blob([png], { type: "image/png" }))).toEqual(["4902370548495"]);
});
