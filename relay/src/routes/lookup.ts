import { Hono } from "hono";
import { jsonError } from "../http";
import { requireUser, type AuthEnv } from "../middleware";
import { lookup, parseSources } from "../sources/lookup";
import { normalizeJan, normalizeTitleQuery } from "../sources/normalize";
import type { LookupQuery } from "../sources/types";

export const lookupRoutes = new Hono<AuthEnv>();

lookupRoutes.get("/lookup", requireUser, async (c) => {
  const deps = c.get("deps");
  const janParam = c.req.query("jan");
  const titleParam = c.req.query("title");
  let query: LookupQuery | null = null;
  if (janParam !== undefined) {
    const jan = normalizeJan(janParam);
    if (jan) query = { kind: "jan", jan };
  } else if (titleParam !== undefined) {
    const title = normalizeTitleQuery(titleParam);
    if (title) query = { kind: "title", title };
  }
  if (!query) {
    return jsonError(
      c,
      400,
      "invalid_query",
      "JAN（8桁か13桁）かタイトル（100文字まで）を指定してください",
    );
  }
  const order = parseSources(c.req.query("sources"));
  if (!order) return jsonError(c, 400, "invalid_query", "取得元の指定が正しくありません");
  const platform = c.req.query("platform")?.trim() || undefined;
  const result = await lookup(query, {
    adapters: deps.sources,
    order,
    all: c.req.query("all") === "1",
    platform,
    ctx: { fetch: deps.fetch, data: deps.data, now: deps.now },
  });
  return c.json(result);
});
