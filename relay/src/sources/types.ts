import type { Candidate, SourceId } from "../api-types";

export type LookupQuery = { kind: "jan"; jan: string } | { kind: "title"; title: string };

export interface SourceContext {
  fetch: typeof fetch;
  data: R2Bucket;
  now(): Date;
}

// 取得元ごとの処理はこの形にそろえる（差し替え・追加ができるように）
export interface SourceAdapter {
  id: SourceId;
  /** キーがそろっているか。false なら search は呼ばれない */
  configured: boolean;
  supports(query: LookupQuery): boolean;
  search(query: LookupQuery, ctx: SourceContext): Promise<Candidate[]>;
}

export class SourceError extends Error {
  constructor(
    readonly kind: "rate_limited" | "error",
    message: string,
  ) {
    super(message);
    this.name = "SourceError";
  }
}
