import { expect, test } from "vitest";
import { parseRestoreArgs, snapshotOwners } from "../../scripts/lib/restore";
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
