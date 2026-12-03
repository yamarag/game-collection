import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

// エラーの応答はすべてこの形：{ error: { code, message } }
export function jsonError(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
): Response {
  return c.json({ error: { code, message } }, status);
}
