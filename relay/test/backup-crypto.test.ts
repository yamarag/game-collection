import { decryptBackup, encryptBackup } from "../src/backup/crypto";
import type { BackupSnapshot } from "../src/backup/tables";

const KEY = btoa(String.fromCharCode(...new Array(32).fill(7)));
const OTHER = btoa(String.fromCharCode(...new Array(32).fill(8)));

const snapshot: BackupSnapshot = {
  version: 1,
  createdAt: "2026-12-03T18:00:00.000Z",
  tables: {
    platforms: [{ id: "p1", owner_id: "u1", name: "Nintendo Switch", short_label: "SW" }],
    works: [{ id: "w1", owner_id: "u1", title: "ゼルダの伝説", cover_image_key: null }],
    editions: [],
    copies: [],
    console_models: [],
    console_units: [],
    photos: [],
    wishlist_items: [],
    user_settings: [{ owner_id: "u1", source_priority: ["rakuten", "yahoo", "igdb"] }],
  },
};

test("暗号化して復号すると元に戻る", async () => {
  expect(await decryptBackup(await encryptBackup(snapshot, KEY), KEY)).toEqual(snapshot);
});

test("先頭は GCB1 で、同じ中身でも毎回違うバイト列になる", async () => {
  const a = await encryptBackup(snapshot, KEY);
  const b = await encryptBackup(snapshot, KEY);
  expect(new TextDecoder().decode(a.slice(0, 4))).toBe("GCB1");
  expect(a).not.toEqual(b);
  expect(new TextDecoder().decode(a)).not.toContain("ゼルダ");
});

test("鍵が違う、1バイトでも書き換えた、先頭が違うと復号できない", async () => {
  const bytes = await encryptBackup(snapshot, KEY);
  await expect(decryptBackup(bytes, OTHER)).rejects.toThrow();
  const flipped = bytes.slice();
  flipped[bytes.length - 1] ^= 1;
  await expect(decryptBackup(flipped, KEY)).rejects.toThrow();
  const wrongMagic = bytes.slice();
  wrongMagic[0] = 0x58;
  await expect(decryptBackup(wrongMagic, KEY)).rejects.toThrow();
  await expect(decryptBackup(new Uint8Array(3), KEY)).rejects.toThrow();
});

test("32バイトでない鍵は例外", async () => {
  await expect(encryptBackup(snapshot, btoa("short"))).rejects.toThrow();
  await expect(encryptBackup(snapshot, "!!not base64!!")).rejects.toThrow();
});

test("version が 1 でなければ復号で例外", async () => {
  const bytes = await encryptBackup({ ...snapshot, version: 2 } as unknown as BackupSnapshot, KEY);
  await expect(decryptBackup(bytes, KEY)).rejects.toThrow();
});
