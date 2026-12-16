import { checkUrl, ipLiteral, isBlockedIp } from "./address";
import { sniffImageType, type ImageType } from "./sniff";

export type FetchedImage = { bytes: Uint8Array<ArrayBuffer>; contentType: ImageType };

export type ImageFetchErrorCode =
  "invalid_url" | "blocked_address" | "not_image" | "too_large" | "fetch_failed";

export class ImageFetchError extends Error {
  constructor(readonly code: ImageFetchErrorCode) {
    super(code);
    this.name = "ImageFetchError";
  }
}

const TIMEOUT_MS = 8000;

/**
 * 本文を maxBytes まで読む。Content-Length が上限を超えれば読まずに、読んだ量が超えればそこでやめて too_large。
 * 取得した画像（Response）にも、送られてきた画像（Request）にも使う
 */
export async function readLimited(
  res: { headers: Headers; body: ReadableStream<Uint8Array> | null },
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel();
    throw new ImageFetchError("too_large");
  }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      // 本文の途中での切断やタイムアウト
      throw new ImageFetchError("fetch_failed");
    }
    const { done, value } = chunk;
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ImageFetchError("too_large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * 画像URLを安全に取得する。リダイレクトは自分でたどり、行き先ごとにアドレスを確かめ直す。
 * 形式は中身の先頭のバイトで判定する。
 */
export async function safeFetchImage(
  raw: string,
  opts: {
    fetch: typeof fetch;
    resolve: (host: string) => Promise<string[]>;
    maxBytes: number;
    maxRedirects: number;
  },
): Promise<FetchedImage> {
  let current = raw;
  for (let hop = 0; ; hop++) {
    const checked = checkUrl(current);
    if (!checked.ok) throw new ImageFetchError(checked.code);
    const host = checked.url.hostname;
    if (!ipLiteral(host)) {
      let addresses: string[];
      try {
        addresses = await opts.resolve(host);
      } catch {
        throw new ImageFetchError("fetch_failed");
      }
      if (addresses.length === 0) throw new ImageFetchError("fetch_failed");
      if (addresses.some(isBlockedIp)) throw new ImageFetchError("blocked_address");
    }
    let res: Response;
    try {
      res = await opts.fetch(checked.url.toString(), {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ImageFetchError("fetch_failed");
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      if (hop >= opts.maxRedirects) throw new ImageFetchError("fetch_failed");
      try {
        current = new URL(location, checked.url).toString();
      } catch {
        throw new ImageFetchError("fetch_failed");
      }
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new ImageFetchError("fetch_failed");
    }
    const bytes = await readLimited(res, opts.maxBytes);
    const contentType = sniffImageType(bytes);
    if (!contentType) throw new ImageFetchError("not_image");
    return { bytes, contentType };
  }
}
