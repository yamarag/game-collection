import {
  encodeUnderTarget,
  fitWithin,
  prepareImage,
  type DecodedImage,
  type ImageCodec,
} from "./resize";

test.each([
  [4032, 3024, 1280, { width: 1280, height: 960 }],
  [3024, 4032, 1280, { width: 960, height: 1280 }],
  [200, 200, 1280, { width: 200, height: 200 }],
  [1000, 333, 400, { width: 400, height: 133 }],
])("fitWithin(%i, %i, %i)", (w, h, max, expected) => {
  expect(fitWithin(w, h, max)).toEqual(expected);
});

const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });

test("encodeUnderTarget は目標以下になった最初の画質で止める", async () => {
  const sizes: Record<string, number> = { "0.82": 300, "0.72": 150, "0.62": 100 };
  const encode = vi.fn(async (q: number) => blobOf(sizes[String(q)] ?? 50));
  const blob = await encodeUnderTarget(encode, 200, 1000);
  expect(blob.size).toBe(150);
  expect(encode.mock.calls.map(([q]) => q)).toEqual([0.82, 0.72]);
});

test("どの画質でも目標を超えるなら一番小さいものを返す", async () => {
  const encode = vi.fn(async (q: number) => blobOf(Math.round(q * 1000)));
  const blob = await encodeUnderTarget(encode, 100, 1000);
  expect(blob.size).toBe(420);
  expect(encode).toHaveBeenCalledTimes(5);
});

test("一番小さいものでも上限を超えるならエラー", async () => {
  const encode = vi.fn(async () => blobOf(2000));
  await expect(encodeUnderTarget(encode, 100, 1000)).rejects.toThrow(
    "画像を十分に小さくできませんでした",
  );
});

// 大きさと画質から、大きさの決まった Blob を返す偽の codec
function fakeCodec(width: number, height: number, bytesPer = 0.1) {
  const close = vi.fn();
  const encode = vi.fn(
    async (_img: DecodedImage, size: { width: number; height: number }, quality: number) =>
      blobOf(Math.round(size.width * size.height * quality * bytesPer)),
  );
  const codec: ImageCodec = { decode: async () => ({ width, height, close }), encode };
  return { codec, encode, close };
}

test("12メガピクセルの写真は元画像 1280×960・小さい画像 400×300 で作り、上限を超えない", async () => {
  const { codec, encode, close } = fakeCodec(4032, 3024);
  const { original, thumb } = await prepareImage(blobOf(10), codec);
  const sizes = encode.mock.calls.map(([, size]) => size);
  expect(sizes).toContainEqual({ width: 1280, height: 960 });
  expect(sizes).toContainEqual({ width: 400, height: 300 });
  expect(original.size).toBeLessThanOrEqual(204_800);
  expect(thumb.size).toBeLessThanOrEqual(40_960);
  expect(close).toHaveBeenCalled();
});

test("元画像は 200KB、小さい画像は 40KB を目標に画質を下げる", async () => {
  // 1280×960×0.82×0.25 ≒ 252KB（超える）、×0.72 ≒ 221KB（超える）、×0.62 ≒ 190KB（収まる）
  const { codec, encode } = fakeCodec(4032, 3024, 0.25);
  const { original } = await prepareImage(blobOf(10), codec);
  const originalQualities = encode.mock.calls
    .filter(([, size]) => size.width === 1280)
    .map(([, , q]) => q);
  expect(originalQualities).toEqual([0.82, 0.72, 0.62]);
  expect(original.size).toBeLessThanOrEqual(204_800);
});

test("どの画質でも 2 MiB を超える元画像はエラー", async () => {
  const { codec } = fakeCodec(4032, 3024, 10);
  await expect(prepareImage(blobOf(10), codec)).rejects.toThrow(
    "画像を十分に小さくできませんでした",
  );
});

test("読めない画像は「画像を読み込めませんでした」", async () => {
  const codec: ImageCodec = {
    decode: async () => {
      throw new Error("decode failed");
    },
    encode: vi.fn(),
  };
  await expect(prepareImage(blobOf(10), codec)).rejects.toThrow("画像を読み込めませんでした");
});
