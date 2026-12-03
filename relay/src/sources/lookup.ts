import type { AttemptStatus, Candidate, LookupResponse, SourceId } from "../api-types";
import { SourceError, type LookupQuery, type SourceAdapter, type SourceContext } from "./types";

export const DEFAULT_SOURCE_ORDER: SourceId[] = ["rakuten", "yahoo", "igdb"];
const KNOWN = new Set<string>(DEFAULT_SOURCE_ORDER);

/** sources パラメータを読む。省略なら既定の順、知らない名前や空なら null。重複は最初だけ残す */
export function parseSources(value: string | undefined): SourceId[] | null {
  if (value === undefined) return [...DEFAULT_SOURCE_ORDER];
  const names = value.split(",").map((s) => s.trim());
  if (names.some((n) => !KNOWN.has(n))) return null;
  const order = [...new Set(names)] as SourceId[];
  return order.length > 0 ? order : null;
}

// 優先順に問い合わせる。all が false なら候補が見つかった時点で止める
export async function lookup(
  query: LookupQuery,
  opts: {
    adapters: SourceAdapter[];
    order: SourceId[];
    all: boolean;
    platform?: string;
    ctx: SourceContext;
  },
): Promise<LookupResponse> {
  const candidates: Candidate[] = [];
  const attempts: LookupResponse["attempts"] = [];
  for (const id of opts.order) {
    const adapter = opts.adapters.find((a) => a.id === id);
    if (!adapter) continue;
    let status: AttemptStatus;
    if (!adapter.supports(query)) status = "unsupported";
    else if (!adapter.configured) status = "not_configured";
    else {
      try {
        const found = await adapter.search(query, opts.ctx);
        candidates.push(...found);
        status = found.length > 0 ? "found" : "empty";
      } catch (err) {
        status = err instanceof SourceError ? err.kind : "error";
        if (!(err instanceof SourceError)) console.error(err);
      }
    }
    attempts.push({ source: id, status });
    if (status === "found" && !opts.all) break;
  }
  const platform = opts.platform;
  const ordered = platform
    ? [
        ...candidates.filter((c) => c.platformName === platform),
        ...candidates.filter((c) => c.platformName !== platform),
      ]
    : candidates;
  return { candidates: ordered, attempts };
}
