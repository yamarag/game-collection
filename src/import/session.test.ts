import type { Candidate } from "../../relay/src/api-types";
import type { Platform } from "@/collection/types";
import { importReducer, initialImportState, type ImportState } from "./session";

const platforms: Platform[] = [
  { id: "ds", name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 1 },
  { id: "3ds", name: "ニンテンドー3DS", shortLabel: "3DS", color: "red", sortOrder: 2 },
];

const header = ["ds/3ds", "タイトル", "パッケージ", "本数", "備考"];
const records = [
  ["DS", "星", "○", "2", ""],
  ["3ds", "月", "", "", ""],
  ["GB", "雲", "×", "1", ""],
];

const loaded = () =>
  importReducer(initialImportState, {
    type: "loaded",
    fileName: "games.csv",
    header,
    records,
    platforms,
  }) as Extract<ImportState, { step: "mapping" }>;

const candidate = { source: "yahoo", title: "星" } as Candidate;

function review() {
  const mapping = loaded();
  const ready = importReducer(mapping, {
    type: "options",
    options: {
      ...mapping.options,
      platformValues: { ...mapping.options.platformValues, GB: null },
    },
  });
  return importReducer(ready, { type: "start", platforms }) as Extract<
    ImportState,
    { step: "review" }
  >;
}

test("loaded で持ち主の見出しから列と機種・箱の値を推測する", () => {
  const state = loaded();
  expect(state.step).toBe("mapping");
  expect(state.options.columns).toMatchObject({ platform: 0, title: 1, box: 2, count: 3, memo: 4 });
  expect(state.options.platformValues).toEqual({ DS: "ds", "3ds": "3ds" });
  expect(state.options.flagValues.box).toEqual({ "○": true, "": false, "×": false });
  expect(state.options.defaults).toEqual({ condition: 3, hasBox: false, hasManual: false });
});

test("column で列を変えると、その列の値から推測し直す", () => {
  const state = importReducer(loaded(), {
    type: "column",
    field: "platform",
    column: null,
    platforms,
  });
  expect(state.step === "mapping" && state.options.platformValues).toEqual({});
  const back = importReducer(state, { type: "column", field: "platform", column: 0, platforms });
  expect(back.step === "mapping" && back.options.platformValues).toEqual({
    DS: "ds",
    "3ds": "3ds",
  });
});

test("start で行を作って確認の段へ進む", () => {
  const state = review();
  expect(state.rows.map((r) => r.rowNumber)).toEqual([2, 3]);
  expect(state.rejected).toEqual([{ rowNumber: 4, title: "雲", reason: "取り込まない機種" }]);
  expect(state.phase).toBe("paused");
  expect(state.platforms).toBe(platforms);
});

test("forget で行の結果と決定を消す（もう一度問い合わせるため）", () => {
  let state: ImportState = review();
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 2,
    result: { status: "error", message: "x" },
  });
  state = importReducer(state, { type: "lookup", rowNumber: 3, result: { status: "not_found" } });
  state = importReducer(state, { type: "forget", rowNumbers: [2] });
  if (state.step !== "review") throw new Error();
  expect(Object.keys(state.lookups)).toEqual(["3"]);
  expect(Object.keys(state.decisions)).toEqual(["3"]);
});

test("lookup の結果で、found は候補 0、multiple は未選択、not_found は csv が初期値になる", () => {
  let state: ImportState = review();
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 2,
    result: { status: "found", candidates: [candidate] },
  });
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 3,
    result: { status: "multiple", candidates: [candidate, candidate] },
  });
  if (state.step !== "review") throw new Error();
  expect(state.decisions[2].candidate).toBe(0);
  expect(state.decisions[3].candidate).toBeNull();
  state = importReducer(state, { type: "lookup", rowNumber: 3, result: { status: "not_found" } });
  expect(state.step === "review" && state.decisions[3].candidate).toBe("csv");
});

test("decide は1行の決定の一部を変える", () => {
  let state: ImportState = review();
  state = importReducer(state, { type: "lookup", rowNumber: 2, result: { status: "not_found" } });
  state = importReducer(state, { type: "decide", rowNumber: 2, decision: { duplicate: "add" } });
  expect(state.step === "review" && state.decisions[2]).toEqual({
    candidate: "csv",
    duplicate: "add",
    workId: null,
  });
});

test("decideAll で、未選択の行をすべて csv に、重なる行をすべて add にする", () => {
  let state: ImportState = review();
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 2,
    result: { status: "multiple", candidates: [candidate, candidate] },
  });
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 3,
    result: { status: "found", candidates: [candidate] },
  });
  state = importReducer(state, { type: "decideAll", change: { unresolved: "csv" } });
  state = importReducer(state, { type: "decideAll", change: { duplicate: "add" } });
  if (state.step !== "review") throw new Error();
  expect(state.decisions[2]).toEqual({ candidate: "csv", duplicate: "add", workId: null });
  expect(state.decisions[3]).toEqual({ candidate: 0, duplicate: "add", workId: null });
});

test("registering で計画を固定し、progress を記録する", () => {
  let state: ImportState = review();
  state = importReducer(state, { type: "registering", plan: [] });
  state = importReducer(state, {
    type: "progress",
    rowNumber: 2,
    progress: {
      registered: 1,
      editionId: "e1",
      workId: "w1",
      error: null,
      coverFailed: false,
      wishlistRemoved: false,
    },
  });
  if (state.step !== "review") throw new Error();
  expect(state.phase).toBe("registering");
  expect(state.plan).toEqual([]);
  expect(state.progress[2].editionId).toBe("e1");
});

test("loadFailed はファイルの段に理由を出し、reset で最初に戻る", () => {
  const failed = importReducer(initialImportState, {
    type: "loadFailed",
    message: "データの行がありません",
  });
  expect(failed).toEqual({ step: "file", error: "データの行がありません" });
  expect(importReducer(review(), { type: "reset" })).toEqual(initialImportState);
});

test("loaded で受け取った行番号を、確認の行に使う", () => {
  const mapping = importReducer(initialImportState, {
    type: "loaded",
    fileName: "games.csv",
    header,
    records: records.slice(0, 2),
    rowNumbers: [2, 4],
    platforms,
  });
  const state = importReducer(mapping, { type: "start", platforms });
  expect(state.step === "review" && state.rows.map((r) => r.rowNumber)).toEqual([2, 4]);
});

test("結果が届く前に変えた重なり・登録先の選択は、結果が届いても残す", () => {
  let state: ImportState = review();
  state = importReducer(state, { type: "decideAll", change: { duplicate: "add" } });
  state = importReducer(state, { type: "decide", rowNumber: 3, decision: { workId: "w9" } });
  state = importReducer(state, {
    type: "lookup",
    rowNumber: 2,
    result: { status: "found", candidates: [candidate] },
  });
  state = importReducer(state, { type: "lookup", rowNumber: 3, result: { status: "not_found" } });
  if (state.step !== "review") throw new Error();
  expect(state.decisions[2]).toEqual({ candidate: 0, duplicate: "add", workId: null });
  expect(state.decisions[3]).toEqual({ candidate: "csv", duplicate: "add", workId: "w9" });
});
