import { backupKeys, keysToPrune } from "../src/backup/retention";

test("日付は日本時間で決める", () => {
  // 2026-12-06T16:00:00Z は日本時間で 12-07（月）01:00
  expect(backupKeys(new Date("2026-12-06T16:00:00Z"))).toEqual({
    daily: "backups/daily/2026-12-07.json.gz.enc",
    weekly: "backups/weekly/2026-12-07.json.gz.enc",
    monthly: "backups/monthly/2026-12.json.gz.enc",
  });
  // 2026-12-06T14:59:59Z は日本時間で 12-06（日）23:59
  expect(backupKeys(new Date("2026-12-06T14:59:59Z")).daily).toBe(
    "backups/daily/2026-12-06.json.gz.enc",
  );
});

test("週のキーはその週の月曜（日曜は前の月曜）", () => {
  expect(backupKeys(new Date("2026-12-13T03:00:00Z")).weekly).toBe(
    "backups/weekly/2026-12-07.json.gz.enc",
  );
  expect(backupKeys(new Date("2026-12-02T03:00:00Z")).weekly).toBe(
    "backups/weekly/2026-11-30.json.gz.enc",
  );
});

test("月の初めで月が変わる", () => {
  expect(backupKeys(new Date("2026-12-31T15:00:00Z")).monthly).toBe(
    "backups/monthly/2027-01.json.gz.enc",
  );
});

test("keysToPrune は新しい順に残す", () => {
  expect(keysToPrune(["d/01", "d/03", "d/02"], 2)).toEqual(["d/01"]);
  expect(keysToPrune(["d/01"], 7)).toEqual([]);
});
