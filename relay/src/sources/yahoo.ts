import type { Candidate } from "../api-types";
import { nonEmpty, readJson, sourceRequest } from "./http";
import { cleanProductTitle, guessPlatform, normalizeJan } from "./normalize";
import { SourceError, type SourceAdapter } from "./types";

const ENDPOINT = "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch";
const LABEL = "Yahoo!";
const MAX_CANDIDATES = 10;

interface YahooHit {
  name?: string;
  code?: string;
  janCode?: string;
  url?: string;
  image?: { small?: string; medium?: string } | null;
  exImage?: { url?: string } | null;
}

// Yahoo!ショッピング 商品検索API（v3）。お店ごとに同じ商品が並ぶので、JAN（なければ code）で1つにまとめる
export function createYahooSource(cfg: { clientId?: string }): SourceAdapter {
  return {
    id: "yahoo",
    configured: Boolean(cfg.clientId),
    supports: () => true,
    async search(query, ctx) {
      if (!cfg.clientId) throw new SourceError("error", `${LABEL}のキーがありません`);
      const params = new URLSearchParams({ appid: cfg.clientId, results: "30", image_size: "600" });
      if (query.kind === "jan") params.set("jan_code", query.jan);
      else params.set("query", query.title);
      const res = await sourceRequest(ctx.fetch, LABEL, `${ENDPOINT}?${params}`);
      const body = await readJson<{ hits?: YahooHit[] }>(res, LABEL);
      const seen = new Set<string>();
      const candidates: Candidate[] = [];
      for (const hit of body.hits ?? []) {
        const rawTitle = nonEmpty(hit.name);
        const code = nonEmpty(hit.code);
        if (!rawTitle || !code) continue;
        const jan = normalizeJan(hit.janCode ?? "");
        const dedupeKey = jan ? `jan:${jan}` : `code:${code}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        candidates.push({
          source: "yahoo",
          sourceRef: code,
          title: cleanProductTitle(rawTitle),
          rawTitle,
          platformName: guessPlatform(rawTitle),
          rawPlatform: null,
          jan,
          imageUrl: nonEmpty(hit.exImage?.url) ?? nonEmpty(hit.image?.medium),
          itemUrl: nonEmpty(hit.url),
        });
        if (candidates.length >= MAX_CANDIDATES) break;
      }
      return candidates;
    },
  };
}
