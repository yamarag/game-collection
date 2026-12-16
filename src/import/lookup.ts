// 取り込む行を、取得元に1行ずつ問い合わせて分類する
import type { Candidate, LookupResponse, SourceId } from "../../relay/src/api-types";
import { normalizeTitleQuery } from "../../relay/src/sources/normalize";
import type { Platform } from "@/collection/types";
import { SOURCE_LABELS } from "@/register/labels";
import { editionKey, matchPlatform, splitProductTitle, titleKey } from "@/register/matching";
import { RelayError, type LookupRequest, type RelayApi } from "@/relay/client";
import type { ImportRow } from "./mapping";

export type LookupResult =
  | { status: "found"; candidates: Candidate[] }
  | { status: "multiple"; candidates: Candidate[] }
  | { status: "not_found" }
  | { status: "error"; message: string };

/** 中継役の取得元は1秒に1回まで（P3 の Interfaces） */
export const LOOKUP_INTERVAL_MS = 1000;
export const RETRY_WAIT_MS = 5000;
export const MAX_RETRIES = 3;

const SOURCES_FAILED = "取得元に問い合わせられませんでした";

/** 問い合わせを続けられない（ログインが切れた） */
export class LookupStopped extends Error {
  readonly reason = "unauthorized";
  constructor(message: string) {
    super(message);
    this.name = "LookupStopped";
  }
}

/**
 * 問い合わせの結果を分ける。その行の機種の候補（なければ機種の分からない候補）を対象にし、
 * 1件か、タイトルが同じものが1件なら found、2件以上なら multiple。タイトルで探した行で、CSV と
 * 候補の版の名前が食い違えば、1件でも multiple（選んでもらう）。候補がなく、回数の制限に
 * かかった取得元があれば、ほかの取得元が見つからなくても error（その取得元では探せていないため）
 */
export function classifyLookup(
  response: LookupResponse,
  row: ImportRow,
  platforms: Platform[],
): LookupResult {
  const { candidates, attempts } = response;
  if (candidates.length === 0) {
    const limited = attempts.filter((a) => a.status === "rate_limited");
    if (limited.length > 0) {
      const names = limited.map((a) => SOURCE_LABELS[a.source]).join("・");
      return {
        status: "error",
        message: `${names}が回数の制限にかかりました。少し待ってから、失敗した行をもう一度問い合わせてください`,
      };
    }
    const searched = attempts.filter(
      (a) => a.status !== "unsupported" && a.status !== "not_configured",
    );
    const failed = searched.length > 0 && searched.every((a) => a.status === "error");
    return failed ? { status: "error", message: SOURCES_FAILED } : { status: "not_found" };
  }

  const platformOf = (c: Candidate) => matchPlatform(platforms, c);
  let pool = candidates.filter((c) => platformOf(c) === row.platformId);
  if (pool.length === 0) pool = candidates.filter((c) => platformOf(c) === null);

  const key = titleKey(row.title);
  const exact = key === "" ? [] : pool.filter((c) => titleKey(c.title) === key);
  // JAN で探した行は、JAN が確かなので版の名前を比べない
  const csvEdition = row.jan ? null : splitProductTitle(row.title).editionName;
  const editionOf = (c: Candidate) => splitProductTitle(c.title).editionName;
  const sameAsCsv = (c: Candidate) => editionKey(editionOf(c)) === editionKey(csvEdition);
  if (csvEdition !== null) {
    const sameEdition = exact.filter((c) => editionOf(c) !== null && sameAsCsv(c));
    if (sameEdition.length === 1) return { status: "found", candidates: sameEdition };
  }
  const agrees = (c: Candidate) => csvEdition === null || editionOf(c) === null || sameAsCsv(c);
  if (pool.length === 1 && agrees(pool[0])) return { status: "found", candidates: pool };
  if (exact.length === 1 && agrees(exact[0])) return { status: "found", candidates: exact };
  if (pool.length > 0) {
    return {
      status: "multiple",
      candidates: [...exact, ...pool.filter((c) => !exact.includes(c))],
    };
  }
  return { status: "not_found" };
}

/** signal が中断されたら（中断されていたら）、すぐに解決する sleep。待ち終えたら中断のリスナーを外す */
export function sleepUnless(signal: AbortSignal) {
  return (ms: number) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) return resolve();
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
}

const retriable = (error: RelayError) =>
  error.status === 0 || error.status === 429 || error.status >= 500;

/** 最後に呼び出しを始めた時刻。実行をまたいで渡すと、中断して再開しても1秒あける */
export type LookupPace = { lastStart: number | null };

/**
 * 行を順に問い合わせ、1行ごとに onResult を呼ぶ。前の呼び出しを始めてから1秒あけ、
 * 回数制限や中継役の一時的な失敗は待ってやり直す。401 なら LookupStopped を投げる。
 * signal が中断されたら、次の呼び出しの前で止まり、待っていた応答の結果も渡さない
 */
export async function runLookups(opts: {
  rows: ImportRow[];
  platforms: Platform[];
  relay: RelayApi;
  sources: SourceId[];
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  signal: AbortSignal;
  pace?: LookupPace;
  onResult: (rowNumber: number, result: LookupResult) => void;
}): Promise<void> {
  const { platforms, relay, sources, sleep, now, signal } = opts;
  const pace = opts.pace ?? { lastStart: null };

  for (const row of opts.rows) {
    if (signal.aborted) return;
    // 中継役が受け付けないタイトル（NFKC にして100文字を超える）は問い合わせない
    if (!row.jan && normalizeTitleQuery(row.title) === null) {
      opts.onResult(row.rowNumber, { status: "not_found" });
      continue;
    }
    const platform = platforms.find((p) => p.id === row.platformId)?.name;
    const request: LookupRequest = {
      ...(row.jan ? { jan: row.jan } : { title: row.title }),
      ...(platform ? { platform } : {}),
      sources,
    };

    let result: LookupResult | null = null;
    for (let retries = 0; result === null; retries++) {
      if (pace.lastStart !== null) {
        const wait = LOOKUP_INTERVAL_MS - (now() - pace.lastStart);
        if (wait > 0) await sleep(wait);
      }
      if (signal.aborted) return;
      pace.lastStart = now();
      const canRetry = retries < MAX_RETRIES;
      try {
        const response = await relay.lookup(request);
        const limited =
          response.candidates.length === 0 &&
          response.attempts.some((a) => a.status === "rate_limited");
        if (limited && canRetry) {
          await sleep(RETRY_WAIT_MS);
          continue;
        }
        result = classifyLookup(response, row, platforms);
      } catch (error) {
        if (error instanceof RelayError && error.status === 401) {
          throw new LookupStopped(error.message);
        }
        if (error instanceof RelayError && retriable(error) && canRetry) {
          await sleep(RETRY_WAIT_MS);
          continue;
        }
        result = {
          status: "error",
          message: error instanceof RelayError ? error.message : SOURCES_FAILED,
        };
      }
    }
    if (signal.aborted) return;
    opts.onResult(row.rowNumber, result);
  }
}
