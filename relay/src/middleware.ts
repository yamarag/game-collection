import { createMiddleware } from "hono/factory";
import type { AppDeps } from "./app";
import type { AuthUser } from "./auth";
import { jsonError } from "./http";

export type AuthEnv = { Variables: { user: AuthUser; deps: AppDeps } };

export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return jsonError(c, 401, "unauthorized", "ログインしてください");
  let user: AuthUser | null;
  try {
    user = await c.get("deps").verifyUser(match[1]);
  } catch {
    return jsonError(
      c,
      503,
      "auth_unavailable",
      "ログインを確かめられませんでした。しばらくしてからやり直してください",
    );
  }
  if (!user) return jsonError(c, 401, "unauthorized", "ログインしてください");
  c.set("user", user);
  await next();
});
