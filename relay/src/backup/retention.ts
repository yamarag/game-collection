// バックアップの保存先のキー（日付は日本時間）と、残す数を超えたキーの判定

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function backupKeys(now: Date): { daily: string; weekly: string; monthly: string } {
  const jst = new Date(now.getTime() + JST_OFFSET_MS);
  const sinceMonday = (jst.getUTCDay() + 6) % 7;
  const monday = new Date(jst.getTime() - sinceMonday * DAY_MS);
  return {
    daily: `backups/daily/${ymd(jst)}.json.gz.enc`,
    weekly: `backups/weekly/${ymd(monday)}.json.gz.enc`,
    monthly: `backups/monthly/${ymd(jst).slice(0, 7)}.json.gz.enc`,
  };
}

/** 名前の新しい順に keep 件を残し、残りを返す */
export function keysToPrune(keys: string[], keep: number): string[] {
  return [...keys].sort().reverse().slice(keep);
}
