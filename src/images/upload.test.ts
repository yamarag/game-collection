import type { RelayApi } from "@/relay/client";
import type { ImageCodec } from "./resize";
import { uploadImageSource } from "./upload";

const codec: ImageCodec = {
  decode: async () => ({ width: 100, height: 100, close: () => {} }),
  encode: async (_img, size) => new Blob([`${size.width}`], { type: "image/jpeg" }),
};

function fakeRelay() {
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(async () => new Blob(["src"], { type: "image/png" })),
    uploadImage: vi.fn(async () => "key-1"),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

test("URL の画像は fetchImage で受け取ってから縮小して保存する", async () => {
  const relay = fakeRelay();
  const key = await uploadImageSource(relay, { kind: "url", url: "https://img.test/a.jpg" }, codec);
  expect(key).toBe("key-1");
  expect(relay.fetchImage).toHaveBeenCalledWith("https://img.test/a.jpg");
  const [files] = relay.uploadImage.mock.calls[0] as unknown as [{ original: Blob; thumb: Blob }];
  expect(files.original.type).toBe("image/jpeg");
  expect(files.thumb.type).toBe("image/jpeg");
});

test("ファイルは取り込まずに縮小して保存する", async () => {
  const relay = fakeRelay();
  const key = await uploadImageSource(relay, { kind: "file", file: new Blob(["x"]) }, codec);
  expect(key).toBe("key-1");
  expect(relay.fetchImage).not.toHaveBeenCalled();
  expect(relay.uploadImage).toHaveBeenCalledTimes(1);
});
