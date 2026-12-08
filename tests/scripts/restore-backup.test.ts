import { expect, test } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  missingAccountMessage,
  parseRestoreArgs,
  restoreSnapshot,
  snapshotOwners,
} from "../../scripts/lib/restore";
import type { BackupSnapshot } from "../../relay/src/backup/tables";

test("parseRestoreArgs は --file と --owner-email を読む", () => {
  expect(
    parseRestoreArgs(["--file", "./b.json.gz.enc", "--owner-email", "me@example.com"]),
  ).toEqual({
    file: "./b.json.gz.enc",
    ownerEmail: "me@example.com",
    replace: false,
    withoutImages: false,
  });
});

test("--replace と --source-owner-id は任意", () => {
  expect(
    parseRestoreArgs([
      "--replace",
      "--owner-email",
      "me@example.com",
      "--source-owner-id",
      "6f1c0a2e-0000-4000-8000-000000000001",
      "--file",
      "b.enc",
    ]),
  ).toEqual({
    file: "b.enc",
    ownerEmail: "me@example.com",
    sourceOwnerId: "6f1c0a2e-0000-4000-8000-000000000001",
    replace: true,
    withoutImages: false,
  });
});

test("--without-images を読む", () => {
  expect(
    parseRestoreArgs(["--file", "b.enc", "--owner-email", "me@example.com", "--without-images"])
      .withoutImages,
  ).toBe(true);
});

test("--file か --owner-email がなければ使い方つきの例外", () => {
  expect(() => parseRestoreArgs(["--owner-email", "me@example.com"])).toThrow(/使い方/);
  expect(() => parseRestoreArgs(["--file", "b.enc"])).toThrow(/使い方/);
  expect(() => parseRestoreArgs(["--file"])).toThrow(/使い方/);
});

test("知らない引数は例外", () => {
  expect(() =>
    parseRestoreArgs(["--file", "b", "--owner-email", "x@example.com", "--force"]),
  ).toThrow(/使い方/);
});

test("snapshotOwners は行の owner_id を重複なしで返す", () => {
  const snap = {
    version: 1,
    createdAt: "",
    tables: {
      platforms: [{ owner_id: "a" }, { owner_id: "b" }],
      works: [{ owner_id: "a" }],
      editions: [],
      copies: [],
      console_models: [],
      console_units: [],
      photos: [],
      wishlist_items: [],
      user_settings: [{ owner_id: "b" }],
    },
  } as BackupSnapshot;
  expect(snapshotOwners(snap).sort()).toEqual(["a", "b"]);
});

test("戻す先のアカウントがないときは、バックアップの所有者 ID と作り直し方を示す", () => {
  const snap = {
    version: 1,
    createdAt: "2026-12-03T18:00:00.000Z",
    tables: { platforms: [{ id: "p1", owner_id: "owner-1" }], works: [] },
  } as unknown as BackupSnapshot;
  const message = missingAccountMessage(snap, "me@example.com");
  expect(message).toContain("owner-1");
  expect(message).toContain("bun run user:create me@example.com --id owner-1");
});

test("表の間で参照が合わないバックアップは、戻す先に触れる前に断る", async () => {
  const snap = {
    version: 1,
    createdAt: "",
    tables: {
      platforms: [{ id: "p1", owner_id: "a" }],
      works: [],
      editions: [{ id: "e1", owner_id: "a", work_id: "w9", platform_id: "p1" }],
    },
  } as unknown as BackupSnapshot;
  // 戻す先に触れたら落ちる
  const admin = new Proxy(
    {},
    {
      get() {
        throw new Error("戻す先に触れた");
      },
    },
  ) as SupabaseClient;
  // 戻しのスクリプトは、この例外のメッセージをそのまま標準エラーに出す
  const err = await restoreSnapshot(admin, snap, { targetOwnerId: "a", replace: true }).catch(
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(Error);
  const { message } = err as Error;
  expect(message).toMatch(/参照が合わない.*editions\.work_id（1件）/);
  expect(message).not.toContain("w9");
  expect(message).not.toContain("e1");
});

test("主キーが重なる行があるバックアップは、戻す先に触れる前に断る", async () => {
  const snap = {
    version: 1,
    createdAt: "",
    tables: {
      platforms: [
        { id: "p1", owner_id: "a" },
        { id: "p1", owner_id: "a" },
      ],
      works: [],
    },
  } as unknown as BackupSnapshot;
  const admin = new Proxy(
    {},
    {
      get() {
        throw new Error("戻す先に触れた");
      },
    },
  ) as SupabaseClient;
  await expect(restoreSnapshot(admin, snap, { targetOwnerId: "a", replace: true })).rejects.toThrow(
    /主キーが重なる.*platforms\.id（1件）/,
  );
});
