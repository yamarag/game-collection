import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AuthUser } from "./auth";
import type { AuthEnv } from "./middleware";
import type { FetchedImage } from "./images/safe-fetch";
import { backupRoutes } from "./routes/backups";
import { imageRoutes } from "./routes/images";
import { lookupRoutes } from "./routes/lookup";
import type { SourceAdapter } from "./sources/types";
import { jsonError } from "./http";

export interface AppDeps {
  verifyUser(token: string): Promise<AuthUser | null>;
  now(): Date;
  allowedOrigins: string[];
  images: R2Bucket;
  data: R2Bucket;
  imageSigningKey: string;
  imageStorageLimitBytes: number;
  /** 取得元の問い合わせや画像の取得に使う fetch（テストでは偽物） */
  fetch: typeof fetch;
  sources: SourceAdapter[];
  /** 画像URLを安全確認つきで取得する */
  safeFetchImage(url: string): Promise<FetchedImage>;
}

export function createApp(deps: AppDeps): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();

  app.use("*", async (c, next) => {
    c.set("deps", deps);
    await next();
  });
  app.use(
    "*",
    cors({
      origin: (origin) => (deps.allowedOrigins.includes(origin) ? origin : null),
      allowHeaders: ["authorization", "content-type"],
      allowMethods: ["GET", "POST", "OPTIONS"],
      maxAge: 600,
    }),
  );

  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/", lookupRoutes);
  app.route("/", imageRoutes);
  app.route("/", backupRoutes);

  app.notFound((c) => jsonError(c, 404, "not_found", "見つかりません"));
  app.onError((err, c) => {
    console.error(err);
    return jsonError(c, 500, "internal_error", "中継役でエラーが起きました");
  });

  return app;
}
