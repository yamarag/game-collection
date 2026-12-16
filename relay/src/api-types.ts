// 画面と共有する中継役の API の型。画面からは `import type` で使う。
// 形を変えるときは docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md の Interfaces も直す。

export type SourceId = "rakuten" | "yahoo" | "igdb";

export interface Candidate {
  source: SourceId;
  /** 楽天：JAN（なければ itemUrl）、Yahoo!：code、IGDB：ゲームのID。editions.source_ref に入れる */
  sourceRef: string;
  /** 整えた商品名。お店の飾りは除き、版の目印の括弧は【初回限定版】の形で残す */
  title: string;
  /** 取得元のままの商品名 */
  rawTitle: string;
  /** 機種マスターの初期値の名前（例 "Nintendo Switch"）。推測できなければ null */
  platformName: string | null;
  /** 取得元のままの機種名 */
  rawPlatform: string | null;
  /** 8桁か13桁 */
  jan: string | null;
  /** 取得元の画像URL。保存するときは POST /images/fetch で取り込む */
  imageUrl: string | null;
  /** 取得元の商品ページ */
  itemUrl: string | null;
}

export type AttemptStatus =
  "found" | "empty" | "unsupported" | "not_configured" | "rate_limited" | "error";

export interface LookupAttempt {
  source: SourceId;
  status: AttemptStatus;
}

export interface LookupResponse {
  /** 取得元の順。platform に一致するものを先に並べる */
  candidates: Candidate[];
  /** 実際に試した順。止めた後の取得元は含めない */
  attempts: LookupAttempt[];
}

export interface SignResponse {
  /** ISO 8601 */
  expiresAt: string;
  /** キーは imageKey。値は絶対URL */
  urls: Record<string, { original: string; thumb: string }>;
}

export interface BackupStatus {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  /** 失敗の理由（秘密情報は含めない） */
  lastError: string | null;
  /** 最後の成功から26時間以上たった、または最後の結果が失敗。true なら画面は警告を出す */
  needsAttention: boolean;
}

/**
 * エラーの応答。code は API ごとのもの（計画の Interfaces の表）のほか、どの API でも
 * `auth_unavailable`（503）・`unauthorized`（401）・`not_found`（404）・`internal_error`（500）がありうる
 */
export interface ApiError {
  error: { code: string; message: string };
}
