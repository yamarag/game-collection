import { Hono } from "hono";
import { jsonError } from "../http";
import type { SignResponse } from "../api-types";
import { ImageFetchError, readLimited, type ImageFetchErrorCode } from "../images/safe-fetch";
import {
  importSigningKey,
  signImageUrl,
  signatureExpiry,
  verifyImageSignature,
} from "../images/signing";
import { sniffImageType, type ImageType } from "../images/sniff";
import {
  IMAGE_VARIANTS,
  imageObjectKey,
  isImageKey,
  isImageVariant,
  putImage,
  type ImageVariant,
} from "../images/store";
import { tryAddUsage } from "../images/usage";
import { requireUser, type AuthEnv } from "../middleware";

export const imageRoutes = new Hono<AuthEnv>();

const FETCH_ERRORS: Record<ImageFetchErrorCode, string> = {
  invalid_url: "画像のURLが正しくありません（http か https のURLを指定してください）",
  blocked_address: "このアドレスからは取り込めません",
  not_image: "画像ではありませんでした",
  too_large: "画像が大きすぎます",
  fetch_failed: "画像を取得できませんでした",
};

imageRoutes.post("/images/fetch", requireUser, async (c) => {
  let url: unknown;
  try {
    url = ((await c.req.json()) as { url?: unknown }).url;
  } catch {
    url = undefined;
  }
  if (typeof url !== "string") return jsonError(c, 422, "invalid_url", FETCH_ERRORS.invalid_url);
  try {
    const image = await c.get("deps").safeFetchImage(url);
    return c.body(image.bytes, 200, {
      "content-type": image.contentType,
      "cache-control": "no-store",
    });
  } catch (err) {
    if (err instanceof ImageFetchError) return jsonError(c, 422, err.code, FETCH_ERRORS[err.code]);
    throw err;
  }
});

const MAX_BYTES: Record<ImageVariant, number> = { original: 2 * 1024 * 1024, thumb: 256 * 1024 };
// 送られてくる本文全体の上限：2つの画像と、multipart の区切りなどの分
const MAX_UPLOAD_BYTES = MAX_BYTES.original + MAX_BYTES.thumb + 128 * 1024;
const STORABLE = new Set<ImageType>(["image/jpeg", "image/png", "image/webp"]);
const MAX_SIGN = 200;

imageRoutes.post("/images", requireUser, async (c) => {
  const deps = c.get("deps");
  const invalid = () =>
    jsonError(
      c,
      400,
      "invalid_image",
      "元画像（original）と小さい画像（thumb）を JPEG・PNG・WebP で送ってください",
    );
  // multipart は全体を読んでからでないと画像の大きさがわからないので、先に本文全体の大きさで断る。
  // Content-Length が上限を超えれば読まずに、Content-Length がなければ読んだ量が超えたところで断る
  let form: FormData;
  try {
    const body = await readLimited(c.req.raw, MAX_UPLOAD_BYTES);
    form = await new Response(body, {
      headers: { "content-type": c.req.header("content-type") ?? "" },
    }).formData();
  } catch (err) {
    if (err instanceof ImageFetchError && err.code === "too_large") {
      return jsonError(c, 413, "too_large", "画像が大きすぎます");
    }
    return invalid();
  }
  const entries = IMAGE_VARIANTS.map((v) => [v, form.get(v)] as const);
  if (entries.some(([, f]) => !(f instanceof File))) return invalid();
  for (const [variant, file] of entries) {
    if ((file as File).size > MAX_BYTES[variant]) {
      return jsonError(c, 413, "too_large", "画像が大きすぎます");
    }
  }
  const files = {} as Record<ImageVariant, { bytes: Uint8Array; contentType: ImageType }>;
  for (const [variant, file] of entries) {
    const bytes = new Uint8Array(await (file as File).arrayBuffer());
    const contentType = sniffImageType(bytes);
    if (!contentType || !STORABLE.has(contentType)) return invalid();
    files[variant] = { bytes, contentType };
  }
  const size = files.original.bytes.byteLength + files.thumb.bytes.byteLength;
  // 先に保存量を足して枠を取り、置けなかったら戻す
  if (!(await tryAddUsage(deps.data, size, deps.imageStorageLimitBytes, deps.now()))) {
    return jsonError(c, 507, "storage_full", "画像の保存量が上限に達しました");
  }
  let imageKey: string;
  try {
    imageKey = await putImage(deps.images, c.get("user").id, files);
  } catch (err) {
    await tryAddUsage(deps.data, -size, Infinity, deps.now());
    throw err;
  }
  return c.json({ imageKey }, 201);
});

imageRoutes.post("/images/sign", requireUser, async (c) => {
  const deps = c.get("deps");
  let keys: unknown;
  try {
    keys = ((await c.req.json()) as { imageKeys?: unknown }).imageKeys;
  } catch {
    keys = undefined;
  }
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > MAX_SIGN ||
    !keys.every(isImageKey)
  ) {
    return jsonError(
      c,
      400,
      "invalid_request",
      `imageKeys に画像のキーを1〜${MAX_SIGN}件指定してください`,
    );
  }
  const now = deps.now();
  const exp = signatureExpiry(now);
  const baseUrl = new URL(c.req.url).origin;
  const ownerId = c.get("user").id;
  const urls: SignResponse["urls"] = {};
  // 無料プランの CPU 時間（10ミリ秒）に収まるよう、鍵の読み込みは1回だけにする
  const key = await importSigningKey(deps.imageSigningKey);
  for (const imageKey of new Set(keys)) {
    const sign = (variant: ImageVariant) =>
      signImageUrl({ baseUrl, ownerId, imageKey, variant, exp, key });
    urls[imageKey] = { original: await sign("original"), thumb: await sign("thumb") };
  }
  const body: SignResponse = { expiresAt: new Date(exp * 1000).toISOString(), urls };
  return c.json(body);
});

// 署名URLでの読み出し（ログイン情報は付かないので、署名で確かめる）
imageRoutes.get("/images/:ownerId/:imageKey/:variant", async (c) => {
  const deps = c.get("deps");
  const { ownerId, imageKey, variant } = c.req.param();
  if (!isImageKey(imageKey) || !isImageVariant(variant)) {
    return jsonError(c, 404, "not_found", "見つかりません");
  }
  const exp = Number(c.req.query("exp"));
  const sig = c.req.query("sig") ?? "";
  const now = deps.now();
  const valid = await verifyImageSignature({
    ownerId,
    imageKey,
    variant,
    exp,
    sig,
    key: deps.imageSigningKey,
    now,
  });
  if (!valid)
    return jsonError(c, 403, "invalid_signature", "画像のURLが正しくないか、期限が切れています");
  const obj = await deps.images.get(imageObjectKey(ownerId, imageKey, variant));
  if (!obj) return jsonError(c, 404, "not_found", "見つかりません");
  const maxAge = Math.max(0, exp - Math.floor(now.getTime() / 1000));
  return c.body(obj.body, 200, {
    "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
    "cache-control": `private, max-age=${maxAge}`,
    "x-content-type-options": "nosniff",
  });
});
