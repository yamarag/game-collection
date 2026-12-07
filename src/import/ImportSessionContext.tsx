/* eslint-disable react-refresh/only-export-components -- フックはプロバイダと同じファイルに置く */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import { DEFAULT_SOURCE_PRIORITY } from "@/collection/api";
import { useCollectionApi } from "@/collection/CollectionApiContext";
import type { Collection, Platform } from "@/collection/types";
import { useRelayApi } from "@/relay/RelayApiContext";
import { decodeCsv, parseCsvRecords } from "./csv";
import { LookupStopped, runLookups, type LookupPace } from "./lookup";
import { planImport } from "./plan";
import { registerPlan } from "./register";
import { importReducer, initialImportState, type ImportAction, type ImportState } from "./session";

type ImportSession = {
  state: ImportState;
  dispatch: Dispatch<ImportAction>;
  /** CSV を読み、対応づけの段へ進む。platforms は値の推測に使う */
  chooseFile(file: File, platforms: Platform[]): Promise<void>;
  /** 対応づけを確定して問い合わせを始める（中継役がなければ問い合わせずに確認へ） */
  start(platforms: Platform[]): void;
  /** 結果のない行（rowNumbers があればその行）を問い合わせる */
  lookup(rowNumbers?: number[]): void;
  pause(): void;
  /** 決めた内容で登録する。2回目からは最初の計画のまま、残りだけを登録する */
  register(collection: Collection): Promise<void>;
  reset(): void;
};

const ImportSessionContext = createContext<ImportSession | null>(null);

const NO_DATA = "データの行がありません。1行目を見出しにした CSV を選んでください";
const READ_FAILED = "ファイルを読み込めませんでした";
const STOPPED = "問い合わせを止めました";

// signal が中断されたら、すぐに解決する sleep
function sleepUnless(signal: AbortSignal) {
  return (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * 取り込みの状態と、問い合わせ・登録の実行。アプリ全体に置き、ほかの画面へ移っても続ける。
 * ログアウトしたら捨てる
 */
export function ImportSessionProvider({ children }: { children: ReactNode }) {
  const api = useCollectionApi();
  const relay = useRelayApi();
  const { session, loading } = useAuth();
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(importReducer, initialImportState);
  const stateRef = useRef(state);
  // 問い合わせと登録は、最後に描いた状態を読む（この効果は下の効果より先に走る）
  useEffect(() => {
    stateRef.current = state;
  });
  const controllerRef = useRef<AbortController | null>(null);
  // 中断して再開しても、前の実行の呼び出しから1秒あける
  const paceRef = useRef<LookupPace>({ lastStart: null });
  // 問い合わせを頼んだ回数。問い合わせ中に頼み直したときも、効果を走らせ直すため
  const [lookupRequest, setLookupRequest] = useState(0);

  // 捨てた回数。ファイルを読み終えたとき、読み始めてから捨てられていたら結果を使わない
  const generationRef = useRef(0);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  const discard = useCallback(() => {
    stop();
    generationRef.current++;
    dispatch({ type: "reset" });
  }, [stop]);

  // 問い合わせ：phase が lookup になったら、結果のない行を順に問い合わせる
  const lookupPhase = state.step === "review" && state.phase === "lookup";
  useEffect(() => {
    if (!lookupPhase || !relay || controllerRef.current) return;
    const current = stateRef.current;
    if (current.step !== "review") return;
    const controller = new AbortController();
    controllerRef.current = controller;
    const rows = current.rows.filter((r) => !(r.rowNumber in current.lookups));

    void (async () => {
      try {
        const sources = await api.fetchSourcePriority().catch(() => DEFAULT_SOURCE_PRIORITY);
        await runLookups({
          rows,
          platforms: current.platforms,
          relay,
          sources,
          sleep: sleepUnless(controller.signal),
          now: () => Date.now(),
          signal: controller.signal,
          pace: paceRef.current,
          onResult: (rowNumber, result) => dispatch({ type: "lookup", rowNumber, result }),
        });
        if (!controller.signal.aborted) dispatch({ type: "phase", phase: "ready" });
      } catch (error) {
        if (controller.signal.aborted) return;
        const message =
          error instanceof LookupStopped ? error.message : `${STOPPED}：${reason(error)}`;
        dispatch({ type: "phase", phase: "paused", message });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    })();
  }, [lookupPhase, lookupRequest, relay, api]);

  // ログアウトしたら途中の取り込みを捨てる
  useEffect(() => {
    if (!loading && !session) discard();
  }, [loading, session, discard]);

  // 問い合わせ中・登録中にページを閉じようとしたら確かめる
  const busy =
    state.step === "review" && (state.phase === "lookup" || state.phase === "registering");
  useEffect(() => {
    if (!busy) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [busy]);

  const value = useMemo<ImportSession>(
    () => ({
      state,
      dispatch,
      async chooseFile(file, platforms) {
        const generation = generationRef.current;
        try {
          const bytes = await file.arrayBuffer();
          if (generationRef.current !== generation) return;
          const table = parseCsvRecords(decodeCsv(bytes));
          if (table.length < 2) {
            dispatch({ type: "loadFailed", message: NO_DATA });
            return;
          }
          const [header, ...records] = table;
          dispatch({
            type: "loaded",
            fileName: file.name,
            header: header.values,
            records: records.map((r) => r.values),
            rowNumbers: records.map((r) => r.rowNumber),
            platforms,
          });
        } catch {
          if (generationRef.current !== generation) return;
          dispatch({ type: "loadFailed", message: READ_FAILED });
        }
      },
      start(platforms) {
        dispatch({ type: "start", platforms });
        dispatch({ type: "phase", phase: relay ? "lookup" : "ready" });
        setLookupRequest((n) => n + 1);
      },
      lookup(rowNumbers) {
        if (!relay) return;
        stop();
        if (rowNumbers) dispatch({ type: "forget", rowNumbers });
        dispatch({ type: "phase", phase: "lookup" });
        setLookupRequest((n) => n + 1);
      },
      pause() {
        stop();
        dispatch({ type: "phase", phase: "paused" });
      },
      async register(collection) {
        const current = stateRef.current;
        if (current.step !== "review") return;
        stop();
        const controller = new AbortController();
        controllerRef.current = controller;
        const plan =
          current.plan ?? planImport(collection, current.rows, current.lookups, current.decisions);
        dispatch({ type: "registering", plan });
        try {
          await registerPlan({
            api,
            relay,
            plan,
            rows: current.rows,
            progress: current.progress,
            signal: controller.signal,
            onProgress: (rowNumber, progress) =>
              dispatch({ type: "progress", rowNumber, progress }),
          });
        } finally {
          if (controllerRef.current === controller) controllerRef.current = null;
          await queryClient.invalidateQueries({ queryKey: ["collection"] });
          if (!controller.signal.aborted) dispatch({ type: "phase", phase: "done" });
        }
      },
      reset: discard,
    }),
    [state, api, relay, queryClient, stop, discard],
  );

  return <ImportSessionContext.Provider value={value}>{children}</ImportSessionContext.Provider>;
}

export function useImportSession(): ImportSession {
  const session = useContext(ImportSessionContext);
  if (!session) throw new Error("useImportSession は ImportSessionProvider の中で使ってください");
  return session;
}
