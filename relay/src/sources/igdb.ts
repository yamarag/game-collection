import type { Candidate } from "../api-types";
import { nonEmpty, readJson, sourceRequest } from "./http";
import { guessPlatform } from "./normalize";
import { SourceError, type SourceAdapter, type SourceContext } from "./types";

const GAMES = "https://api.igdb.com/v4/games";
const TOKEN = "https://id.twitch.tv/oauth2/token";
const TOKEN_KEY = "state/igdb-token.json";
const LABEL = "IGDB";
const REFRESH_MARGIN_MS = 24 * 60 * 60 * 1000;

interface IgdbGame {
  id?: number;
  name?: string;
  cover?: { image_id?: string } | null;
  platforms?: { name?: string }[] | null;
}

interface StoredToken {
  accessToken: string;
  expiresAt: string;
}

function escapeApicalypse(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

// IGDB（Twitch の client_credentials のトークンを DATA に保存して使い回す）。タイトル検索だけ
export function createIgdbSource(cfg: { clientId?: string; clientSecret?: string }): SourceAdapter {
  async function fetchToken(ctx: SourceContext): Promise<string> {
    const params = new URLSearchParams({
      client_id: cfg.clientId!,
      client_secret: cfg.clientSecret!,
      grant_type: "client_credentials",
    });
    const res = await sourceRequest(ctx.fetch, LABEL, `${TOKEN}?${params}`, { method: "POST" });
    const body = await readJson<{ access_token?: string; expires_in?: number }>(
      res,
      "IGDB のトークン",
    );
    if (!body.access_token || typeof body.expires_in !== "number") {
      throw new SourceError("error", "IGDB のトークンを読めませんでした");
    }
    const token: StoredToken = {
      accessToken: body.access_token,
      expiresAt: new Date(ctx.now().getTime() + body.expires_in * 1000).toISOString(),
    };
    await ctx.data.put(TOKEN_KEY, JSON.stringify(token));
    return token.accessToken;
  }

  async function savedToken(ctx: SourceContext): Promise<string | null> {
    const obj = await ctx.data.get(TOKEN_KEY);
    if (!obj) return null;
    try {
      const token = (await obj.json()) as StoredToken;
      if (Date.parse(token.expiresAt) - ctx.now().getTime() < REFRESH_MARGIN_MS) return null;
      return token.accessToken;
    } catch {
      return null;
    }
  }

  function searchGames(ctx: SourceContext, token: string, title: string): Promise<Response> {
    return sourceRequest(ctx.fetch, LABEL, GAMES, {
      method: "POST",
      headers: {
        "client-id": cfg.clientId!,
        authorization: `Bearer ${token}`,
        accept: "application/json",
      },
      body: `search "${escapeApicalypse(title)}"; fields name,cover.image_id,platforms.name; limit 10;`,
    });
  }

  return {
    id: "igdb",
    configured: Boolean(cfg.clientId && cfg.clientSecret),
    supports: (query) => query.kind === "title",
    async search(query, ctx) {
      if (!cfg.clientId || !cfg.clientSecret)
        throw new SourceError("error", `${LABEL}のキーがありません`);
      if (query.kind !== "title") return [];
      let res = await searchGames(
        ctx,
        (await savedToken(ctx)) ?? (await fetchToken(ctx)),
        query.title,
      );
      if (res.status === 401) res = await searchGames(ctx, await fetchToken(ctx), query.title);
      const games = await readJson<IgdbGame[]>(res, LABEL);
      return games.flatMap((game): Candidate[] => {
        const name = nonEmpty(game.name);
        if (!name || typeof game.id !== "number") return [];
        const platformNames = (game.platforms ?? [])
          .map((p) => nonEmpty(p.name))
          .filter((n): n is string => n !== null);
        const recognized = new Set(
          platformNames.map((n) => guessPlatform(n)).filter((n): n is string => n !== null),
        );
        const imageId = nonEmpty(game.cover?.image_id);
        return [
          {
            source: "igdb",
            sourceRef: String(game.id),
            title: name,
            rawTitle: name,
            platformName: recognized.size === 1 ? [...recognized][0] : null,
            rawPlatform: platformNames.length > 0 ? platformNames.join(", ") : null,
            jan: null,
            imageUrl: imageId
              ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.jpg`
              : null,
            itemUrl: null,
          },
        ];
      });
    },
  };
}
