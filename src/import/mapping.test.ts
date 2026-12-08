import type { Platform } from "@/collection/types";
import {
  buildRows,
  distinctValues,
  guessColumns,
  guessFlag,
  guessPlatformValue,
  mappingReady,
  parseConditionValue,
  parseCount,
  type MappingOptions,
} from "./mapping";

const platforms: Platform[] = [
  { id: "ds", name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 1 },
  { id: "3ds", name: "ニンテンドー3DS", shortLabel: "3DS", color: "red", sortOrder: 2 },
];

test("持ち主の CSV の見出しを推測する", () => {
  expect(guessColumns(["ds/3ds", "タイトル", "パッケージ", "本数", "備考"])).toEqual({
    title: 1,
    platform: 0,
    jan: null,
    condition: null,
    box: 2,
    manual: null,
    memo: 4,
    count: 3,
  });
});

test("英語の見出しを推測する", () => {
  expect(guessColumns(["Title", "Platform", "JAN", "Memo"])).toMatchObject({
    title: 0,
    platform: 1,
    jan: 2,
    memo: 3,
  });
});

test("1つの列を2つの項目に当てない", () => {
  expect(guessColumns(["箱・説明書"])).toMatchObject({ box: 0, manual: null });
});

test("知らない見出しはどの項目にも当てない", () => {
  expect(Object.values(guessColumns(["購入日", "価格"])).every((v) => v === null)).toBe(true);
});

test("distinctValues は出てきた順に、前後の空白を消して重複を除く", () => {
  expect(distinctValues([["DS"], [" DS "], [""], ["3DS"], []], 0)).toEqual(["DS", "", "3DS"]);
});

test("機種の値を推測する", () => {
  expect(guessPlatformValue("ds", platforms)).toBe("ds");
  expect(guessPlatformValue("3DS", platforms)).toBe("3ds");
  expect(guessPlatformValue("ニンテンドー3DS", platforms)).toBe("3ds");
  expect(guessPlatformValue("GBA", platforms)).toBeNull();
  expect(guessPlatformValue("", platforms)).toBeNull();
});

test("guessFlag", () => {
  for (const v of ["○", "◯", "あり", "有", "yes", "TRUE", "1", "済"])
    expect(guessFlag(v)).toBe(true);
  for (const v of ["×", "なし", "無", "no", "false", "0", "-", ""])
    expect(guessFlag(v)).toBe(false);
  expect(guessFlag("つぶれ")).toBeNull();
});

test("parseConditionValue", () => {
  expect(parseConditionValue("4")).toBe(4);
  expect(parseConditionValue("４")).toBe(4);
  expect(parseConditionValue("良い")).toBe(4);
  expect(parseConditionValue("4 良い")).toBe(4);
  expect(parseConditionValue("難あり")).toBe(1);
  expect(parseConditionValue("6")).toBeNull();
  expect(parseConditionValue("45")).toBeNull();
  expect(parseConditionValue("きれい")).toBeNull();
  expect(parseConditionValue("")).toBeNull();
});

test("parseCount", () => {
  expect(parseCount("")).toBe(1);
  expect(parseCount("２")).toBe(2);
  expect(parseCount("3本")).toBe(3);
  expect(parseCount("2 本")).toBe(2);
  expect(parseCount("2　本")).toBe(2);
  expect(parseCount("0")).toBe(0);
  expect(parseCount("99")).toBe(99);
  expect(parseCount("-1")).toBeNull();
  expect(parseCount("たくさん")).toBeNull();
  expect(parseCount("100")).toBeNull();
  expect(parseCount("1.5")).toBeNull();
  expect(parseCount("本")).toBeNull();
  expect(parseCount(" 本 ")).toBeNull();
});

const options = (over: Partial<MappingOptions> = {}): MappingOptions => ({
  columns: guessColumns(["ds/3ds", "タイトル", "パッケージ", "本数", "備考"]),
  platformValues: { DS: "ds", "3DS": "3ds", GBA: null },
  defaultPlatformId: null,
  flagValues: { box: { "○": true, "": false, "×": false }, manual: {} },
  defaults: { condition: 3, hasBox: false, hasManual: false },
  ...over,
});

test("buildRows：本数・箱・既定値・飛ばす値・空のタイトル・0本・読めない本数", () => {
  const records = [
    ["DS", "星", "○", "2", "美品"],
    ["3DS", "月", "", "", ""],
    ["GBA", "太陽", "○", "1", ""],
    ["DS", "", "○", "1", ""],
    ["DS", "雲", "×", "0", ""],
    ["DS", "雨", "×", "many", ""],
  ];
  expect(buildRows(records, options())).toEqual({
    rows: [
      {
        rowNumber: 2,
        title: "星",
        platformId: "ds",
        jan: null,
        condition: 3,
        hasBox: true,
        hasManual: false,
        memo: "美品",
        count: 2,
      },
      {
        rowNumber: 3,
        title: "月",
        platformId: "3ds",
        jan: null,
        condition: 3,
        hasBox: false,
        hasManual: false,
        memo: "",
        count: 1,
      },
    ],
    rejected: [
      { rowNumber: 4, title: "太陽", reason: "取り込まない機種" },
      { rowNumber: 5, title: "", reason: "タイトルが空" },
      { rowNumber: 6, title: "雲", reason: "本数が0" },
      { rowNumber: 7, title: "雨", reason: "本数が読めません" },
    ],
  });
});

test("buildRows：機種の列がなければ既定の機種、状態・説明書・JAN の列を読む", () => {
  const result = buildRows(
    [
      ["星", "4", "あり", "4902370548495"],
      ["月", "きれい", "?", "12"],
    ],
    {
      columns: {
        title: 0,
        platform: null,
        jan: 3,
        condition: 1,
        box: null,
        manual: 2,
        memo: null,
        count: null,
      },
      platformValues: {},
      defaultPlatformId: "3ds",
      flagValues: { box: {}, manual: { あり: true } },
      defaults: { condition: 5, hasBox: true, hasManual: false },
    },
  );
  expect(result.rows).toEqual([
    expect.objectContaining({
      platformId: "3ds",
      jan: "4902370548495",
      condition: 4,
      hasBox: true,
      hasManual: true,
    }),
    expect.objectContaining({
      platformId: "3ds",
      jan: null,
      condition: 5,
      hasBox: true,
      hasManual: false,
    }),
  ]);
});

test("mappingReady", () => {
  const records = [
    ["DS", "星"],
    ["PSP", "月"],
  ];
  const base = options({
    columns: { ...options().columns, title: 1, platform: 0, box: null, count: null, memo: null },
    platformValues: { DS: "ds", PSP: null },
  });
  expect(mappingReady(base, records)).toBe(true);
  expect(mappingReady({ ...base, platformValues: { DS: "ds" } }, records)).toBe(false);
  expect(mappingReady({ ...base, columns: { ...base.columns, title: null } }, records)).toBe(false);
  const noPlatform = { ...base, columns: { ...base.columns, platform: null } };
  expect(mappingReady(noPlatform, records)).toBe(false);
  expect(mappingReady({ ...noPlatform, defaultPlatformId: "ds" }, records)).toBe(true);
});

test("値が constructor や __proto__ でも、選んでいない値として扱う", () => {
  const records = [
    ["constructor", "星", "constructor", "1", ""],
    ["DS", "月", "__proto__", "1", ""],
  ];
  const opts = options({ platformValues: { DS: "ds" }, flagValues: { box: {}, manual: {} } });
  expect(mappingReady(opts, records)).toBe(false);
  expect(mappingReady(opts, [["__proto__", "星"]])).toBe(false);
  expect(buildRows(records, { ...opts, defaults: { ...opts.defaults, hasBox: true } })).toEqual({
    rows: [expect.objectContaining({ title: "月", platformId: "ds", hasBox: true })],
    rejected: [{ rowNumber: 2, title: "星", reason: "機種が選ばれていません" }],
  });
});

test("buildRows：行番号を渡せば、その番号を使う", () => {
  const result = buildRows(
    [
      ["DS", "星", "", "", ""],
      ["DS", "", "", "", ""],
    ],
    options(),
    [2, 5],
  );
  expect(result.rows.map((r) => r.rowNumber)).toEqual([2]);
  expect(result.rejected).toEqual([{ rowNumber: 5, title: "", reason: "タイトルが空" }]);
});
