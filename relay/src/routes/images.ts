import { Hono } from "hono";
import { jsonError } from "../http";
import { ImageFetchError, type ImageFetchErrorCode } from "../images/safe-fetch";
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
