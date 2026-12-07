// 取り込みの状態（ファイル → 対応づけ → 問い合わせと確認 → 登録）
import type { Platform } from "@/collection/types";
import type { LookupResult } from "./lookup";
import {
  buildRows,
  distinctValues,
  guessColumns,
  guessFlag,
  guessPlatformValue,
  type ImportField,
  type ImportRow,
  type MappingOptions,
  type RejectedRow,
} from "./mapping";
import { initialDecision, type PlannedRow, type RowDecision } from "./plan";
import type { RowProgress } from "./register";

/** 問い合わせ中・止めている・確認できる・登録中・登録し終えた */
export type ReviewPhase = "lookup" | "paused" | "ready" | "registering" | "done";

export type ImportState =
  | { step: "file"; error: string | null }
  | {
      step: "mapping";
      fileName: string;
      header: string[];
      records: string[][];
      /** records のファイルでの行番号 */
      rowNumbers: number[];
      options: MappingOptions;
    }
  | {
      step: "review";
      fileName: string;
      /** 問い合わせの機種名と候補の分類に使う */
      platforms: Platform[];
      rows: ImportRow[];
      rejected: RejectedRow[];
      lookups: Record<number, LookupResult>;
      decisions: Record<number, RowDecision>;
      progress: Record<number, RowProgress>;
      /** 登録を始めたときの計画。やり直しでも同じ計画を使う（登録した行が重なりに変わらないように） */
      plan: PlannedRow[] | null;
      phase: ReviewPhase;
      message: string | null;
    };

export type ImportAction =
  | {
      type: "loaded";
      fileName: string;
      header: string[];
      records: string[][];
      /** records のファイルでの行番号。なければ見出しを1行目として数える */
      rowNumbers?: number[];
      platforms: Platform[];
    }
  | { type: "loadFailed"; message: string }
  | { type: "column"; field: ImportField; column: number | null; platforms: Platform[] }
  | { type: "options"; options: MappingOptions }
  | { type: "start"; platforms: Platform[] }
  | { type: "lookup"; rowNumber: number; result: LookupResult }
  | { type: "forget"; rowNumbers: number[] }
  | { type: "phase"; phase: ReviewPhase; message?: string | null }
  | { type: "decide"; rowNumber: number; decision: Partial<RowDecision> }
  | { type: "decideAll"; change: { duplicate: "add" | "skip" } | { unresolved: "csv" } }
  | { type: "registering"; plan: PlannedRow[] }
  | { type: "progress"; rowNumber: number; progress: RowProgress }
  | { type: "reset" };

export const initialImportState: ImportState = { step: "file", error: null };

function guessPlatformValues(records: string[][], column: number | null, platforms: Platform[]) {
  if (column === null) return {};
  const entries = distinctValues(records, column).map(
    (value) => [value, guessPlatformValue(value, platforms)] as const,
  );
  return Object.fromEntries(entries.filter(([, id]) => id !== null)) as Record<
    string,
    string | null
  >;
}

function guessFlagValues(records: string[][], column: number | null) {
  if (column === null) return {};
  const entries = distinctValues(records, column).map(
    (value) => [value, guessFlag(value)] as const,
  );
  return Object.fromEntries(entries.filter(([, flag]) => flag !== null)) as Record<string, boolean>;
}

export function importReducer(state: ImportState, action: ImportAction): ImportState {
  switch (action.type) {
    case "loaded": {
      const columns = guessColumns(action.header);
      return {
        step: "mapping",
        fileName: action.fileName,
        header: action.header,
        records: action.records,
        rowNumbers: action.rowNumbers ?? action.records.map((_, i) => i + 2),
        options: {
          columns,
          platformValues: guessPlatformValues(action.records, columns.platform, action.platforms),
          defaultPlatformId: null,
          flagValues: {
            box: guessFlagValues(action.records, columns.box),
            manual: guessFlagValues(action.records, columns.manual),
          },
          defaults: { condition: 3, hasBox: false, hasManual: false },
        },
      };
    }
    case "loadFailed":
      return { step: "file", error: action.message };
    case "reset":
      return initialImportState;
  }

  if (state.step === "mapping") {
    switch (action.type) {
      case "column": {
        const options = {
          ...state.options,
          columns: { ...state.options.columns, [action.field]: action.column },
        };
        if (action.field === "platform") {
          options.platformValues = guessPlatformValues(
            state.records,
            action.column,
            action.platforms,
          );
        }
        if (action.field === "box" || action.field === "manual") {
          options.flagValues = {
            ...options.flagValues,
            [action.field]: guessFlagValues(state.records, action.column),
          };
        }
        return { ...state, options };
      }
      case "options":
        return { ...state, options: action.options };
      case "start": {
        const { rows, rejected } = buildRows(state.records, state.options, state.rowNumbers);
        return {
          step: "review",
          fileName: state.fileName,
          platforms: action.platforms,
          rows,
          rejected,
          lookups: {},
          decisions: {},
          progress: {},
          plan: null,
          phase: "paused",
          message: null,
        };
      }
    }
    return state;
  }

  if (state.step !== "review") return state;
  switch (action.type) {
    case "lookup": {
      // 候補は結果から選び直す。重なり・登録先は、結果が届く前に選んだものを残す
      const initial = initialDecision(action.result);
      const before = state.decisions[action.rowNumber];
      const decision = before ? { ...before, candidate: initial.candidate } : initial;
      return {
        ...state,
        lookups: { ...state.lookups, [action.rowNumber]: action.result },
        decisions: { ...state.decisions, [action.rowNumber]: decision },
      };
    }
    case "forget": {
      const lookups = { ...state.lookups };
      const decisions = { ...state.decisions };
      for (const n of action.rowNumbers) {
        delete lookups[n];
        delete decisions[n];
      }
      return { ...state, lookups, decisions };
    }
    case "phase":
      return { ...state, phase: action.phase, message: action.message ?? null };
    case "decide": {
      const current =
        state.decisions[action.rowNumber] ?? initialDecision(state.lookups[action.rowNumber]);
      return {
        ...state,
        decisions: { ...state.decisions, [action.rowNumber]: { ...current, ...action.decision } },
      };
    }
    case "decideAll": {
      const decisions = { ...state.decisions };
      const { change } = action;
      for (const row of state.rows) {
        const current = decisions[row.rowNumber] ?? initialDecision(state.lookups[row.rowNumber]);
        if ("duplicate" in change) {
          decisions[row.rowNumber] = { ...current, duplicate: change.duplicate };
        } else if (current.candidate === null) {
          decisions[row.rowNumber] = { ...current, candidate: change.unresolved };
        }
      }
      return { ...state, decisions };
    }
    case "registering":
      return { ...state, plan: action.plan, phase: "registering", message: null };
    case "progress":
      return { ...state, progress: { ...state.progress, [action.rowNumber]: action.progress } };
  }
  return state;
}
