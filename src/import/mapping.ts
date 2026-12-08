// CSV の列と値を、ソフトの項目に対応づける
import { guessPlatform, normalizeJan } from "../../relay/src/sources/normalize";
import { normalizeForSearch } from "@/collection/search";
import type { Condition, Platform } from "@/collection/types";
import { CONDITION_LABELS } from "@/lib/condition";
import { matchPlatform } from "@/register/matching";

export type ImportField =
  "title" | "platform" | "jan" | "condition" | "box" | "manual" | "memo" | "count";

/** 画面に並べる順。列の推測もこの順に当てる */
export const IMPORT_FIELDS: readonly ImportField[] = [
  "title",
  "platform",
  "jan",
  "condition",
  "box",
  "manual",
  "memo",
  "count",
];

export const FIELD_LABELS: Record<ImportField, string> = {
  title: "タイトル",
  platform: "機種",
  jan: "JAN",
  condition: "状態",
  box: "箱",
  manual: "説明書",
  memo: "メモ",
  count: "本数",
};

/** 項目ごとの列の番号。null は列なし */
export type ColumnMapping = Record<ImportField, number | null>;

// 見出しに含まれていれば、その項目の列と推測する語（normalizeForSearch した形）
const HEADER_WORDS: Record<ImportField, string[]> = {
  title: ["タイトル", "title", "作品", "名前", "商品名"],
  platform: ["機種", "ハード", "platform"],
  jan: ["jan", "バーコード"],
  condition: ["状態"],
  box: ["箱", "パッケージ"],
  manual: ["説明書"],
  memo: ["メモ", "備考", "memo"],
  count: ["本数", "数量", "数"],
};

function headerMatches(field: ImportField, header: string): boolean {
  const h = normalizeForSearch(header);
  if (h === "") return false;
  if (HEADER_WORDS[field].some((w) => h.includes(normalizeForSearch(w)))) return true;
  // 「ds/3ds」のように機種の名前そのものが見出しになっている列
  return field === "platform" && guessPlatform(header) !== null;
}

/** 見出しから列を推測する。1つの列は、IMPORT_FIELDS の順で先に当たった項目だけが取る */
export function guessColumns(header: string[]): ColumnMapping {
  const taken = new Set<number>();
  const result = {} as ColumnMapping;
  for (const field of IMPORT_FIELDS) {
    const index = header.findIndex((h, i) => !taken.has(i) && headerMatches(field, h));
    result[field] = index >= 0 ? index : null;
    if (index >= 0) taken.add(index);
  }
  return result;
}

const cell = (record: string[], column: number) => (record[column] ?? "").trim();

/** 列に出てきた値（前後の空白を消したもの）を、出てきた順に重複なく並べる。空は "" */
export function distinctValues(records: string[][], column: number): string[] {
  return [...new Set(records.map((r) => cell(r, column)))];
}

/** 機種の列の値を、利用者の機種マスターの機種に推測する。合わなければ null */
export function guessPlatformValue(value: string, platforms: Platform[]): string | null {
  if (value.trim() === "") return null;
  return matchPlatform(platforms, { platformName: guessPlatform(value), rawPlatform: value });
}

const YES = new Set(["○", "◯", "あり", "有", "yes", "true", "1", "済"]);
const NO = new Set(["×", "なし", "無", "no", "false", "0", "-", ""]);

/** 箱・説明書の値を「あり」「なし」に推測する。どちらでもなければ null */
export function guessFlag(value: string): boolean | null {
  const v = value.normalize("NFKC").trim().toLowerCase();
  if (YES.has(v)) return true;
  if (NO.has(v)) return false;
  return null;
}

/** 状態の値（1〜5 の数字か、状態の言葉）を読む。読めなければ null */
export function parseConditionValue(value: string): Condition | null {
  const v = value.normalize("NFKC").trim();
  const digit = /^([1-5])(?!\d)/.exec(v);
  if (digit) return Number(digit[1]) as Condition;
  const compact = v.replace(/\s+/g, "");
  for (const [n, label] of Object.entries(CONDITION_LABELS)) {
    if (compact === label) return Number(n) as Condition;
  }
  return null;
}

const MAX_COUNT = 99;

/** 本数を読む。空は1。0〜99 の整数（全角数字と末尾の「本」を許す）でなければ null */
export function parseCount(value: string): number | null {
  const raw = value.normalize("NFKC").trim();
  if (raw === "") return 1;
  const v = raw.replace(/\s*本$/, "");
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n <= MAX_COUNT ? n : null;
}

/**
 * CSV の値をキーにした対応表を引く。constructor などの継承したキーは見ない。
 * 対応表を作るときも、代入ではなく Object.fromEntries や計算したキーで作る（__proto__ を自身のキーにするため）
 */
export function valueOf<T>(table: Record<string, T>, value: string): T | undefined {
  return Object.hasOwn(table, value) ? table[value] : undefined;
}

export type MappingOptions = {
  columns: ColumnMapping;
  /** 機種の列の値 → 機種の ID。null は「この値の行は取り込まない」 */
  platformValues: Record<string, string | null>;
  /** 機種の列がないときに全行に当てる機種 */
  defaultPlatformId: string | null;
  /** 箱・説明書の列の値 → あり／なし。ない値は初期値 */
  flagValues: { box: Record<string, boolean>; manual: Record<string, boolean> };
  /** 列がない・値が読めないときの初期値 */
  defaults: { condition: Condition; hasBox: boolean; hasManual: boolean };
};

export type ImportRow = {
  /** スプレッドシートの行番号（見出しが1、データは2から） */
  rowNumber: number;
  title: string;
  platformId: string;
  jan: string | null;
  condition: Condition;
  hasBox: boolean;
  hasManual: boolean;
  memo: string;
  count: number;
};

export type RejectedRow = { rowNumber: number; title: string; reason: string };

/**
 * 見出しを除いたデータの行を、取り込む行と取り込まない行に分ける。
 * rowNumbers はファイルでの行番号（なければ見出しを1行目として数える）
 */
export function buildRows(
  records: string[][],
  options: MappingOptions,
  rowNumbers?: number[],
): { rows: ImportRow[]; rejected: RejectedRow[] } {
  const { columns, defaults } = options;
  const read = (record: string[], field: ImportField) => {
    const column = columns[field];
    return column === null ? null : cell(record, column);
  };
  const flag = (record: string[], field: "box" | "manual", fallback: boolean) => {
    const value = read(record, field);
    return value === null ? fallback : (valueOf(options.flagValues[field], value) ?? fallback);
  };

  const rows: ImportRow[] = [];
  const rejected: RejectedRow[] = [];
  records.forEach((record, index) => {
    const rowNumber = rowNumbers?.[index] ?? index + 2;
    const title = read(record, "title") ?? "";
    const reject = (reason: string) => rejected.push({ rowNumber, title, reason });

    if (title === "") return reject("タイトルが空");
    const platformValue = read(record, "platform");
    const platformId =
      platformValue === null
        ? options.defaultPlatformId
        : valueOf(options.platformValues, platformValue);
    if (platformId === null) return reject("取り込まない機種");
    if (platformId === undefined) return reject("機種が選ばれていません");
    const count = parseCount(read(record, "count") ?? "");
    if (count === null) return reject("本数が読めません");
    if (count === 0) return reject("本数が0");

    const janValue = read(record, "jan");
    const conditionValue = read(record, "condition");
    rows.push({
      rowNumber,
      title,
      platformId,
      jan: janValue ? normalizeJan(janValue) : null,
      condition: (conditionValue && parseConditionValue(conditionValue)) || defaults.condition,
      hasBox: flag(record, "box", defaults.hasBox),
      hasManual: flag(record, "manual", defaults.hasManual),
      memo: read(record, "memo") ?? "",
      count,
    });
  });
  return { rows, rejected };
}

/** 問い合わせを始められるか。タイトルの列があり、機種がすべての行で決まっている */
export function mappingReady(options: MappingOptions, records: string[][]): boolean {
  const { columns } = options;
  if (columns.title === null) return false;
  if (columns.platform === null) return options.defaultPlatformId !== null;
  return distinctValues(records, columns.platform).every((v) =>
    Object.hasOwn(options.platformValues, v),
  );
}
