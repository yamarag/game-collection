import type { Candidate } from "../api-types";
import { nonEmpty, readJson, sourceRequest } from "./http";
import { cleanProductTitle, guessPlatform, normalizeJan } from "./normalize";
import { SourceError, type SourceAdapter } from "./types";

const ENDPOINT = "https://openapi.rakuten.co.jp/services/api/BooksGame/Search/20170404";
const LABEL = "楽天";

interface RakutenItem {
  title?: string;
  hardware?: string;
  jan?: string;
  itemUrl?: string;
  largeImageUrl?: string;
  mediumImageUrl?: string;
}

// 楽天ブックス ゲーム検索API（2017-04-04、formatVersion=2）
export function createRakutenSource(cfg: {
  applicationId?: string;
  accessKey?: string;
  referer?: string;
}): SourceAdapter {
  return {
    id: "rakuten",
    configured: Boolean(cfg.applicationId && cfg.accessKey),
    supports: () => true,
    async search(query, ctx) {
      if (!cfg.applicationId || !cfg.accessKey)
        throw new SourceError("error", `${LABEL}のキーがありません`);
      const params = new URLSearchParams({
        format: "json",
        formatVersion: "2",
        applicationId: cfg.applicationId,
        accessKey: cfg.accessKey,
        hits: "20",
        outOfStockFlag: "1",
      });
      if (query.kind === "jan") params.set("jan", query.jan);
      else params.set("title", query.title);
      const headers: Record<string, string> = {};
      if (cfg.referer) {
        headers.referer = cfg.referer;
        headers.origin = new URL(cfg.referer).origin;
      }
      const res = await sourceRequest(ctx.fetch, LABEL, `${ENDPOINT}?${params}`, { headers });
      if (res.status === 404) return [];
      const body = await readJson<{ Items?: RakutenItem[] }>(res, LABEL);
      return (body.Items ?? []).flatMap((item): Candidate[] => {
        const rawTitle = nonEmpty(item.title);
        if (!rawTitle) return [];
        const jan = normalizeJan(item.jan ?? "");
        const itemUrl = nonEmpty(item.itemUrl);
        const sourceRef = jan ?? itemUrl;
        if (!sourceRef) return [];
        const rawPlatform = nonEmpty(item.hardware);
        return [
          {
            source: "rakuten",
            sourceRef,
            title: cleanProductTitle(rawTitle),
            rawTitle,
            platformName: guessPlatform(rawPlatform),
            rawPlatform,
            jan,
            imageUrl: nonEmpty(item.largeImageUrl) ?? nonEmpty(item.mediumImageUrl),
            itemUrl,
          },
        ];
      });
    },
  };
}
