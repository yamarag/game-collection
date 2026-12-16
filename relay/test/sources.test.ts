import { env } from "cloudflare:test";
import { createIgdbSource } from "../src/sources/igdb";
import { createRakutenSource } from "../src/sources/rakuten";
import { SourceError, type SourceContext } from "../src/sources/types";
import { createYahooSource } from "../src/sources/yahoo";
import igdbGames from "./fixtures/igdb-games.json";
import rakutenJan from "./fixtures/rakuten-jan.json";
import rakutenTitle from "./fixtures/rakuten-title.json";
import yahooJan from "./fixtures/yahoo-jan.json";
import yahooTitle from "./fixtures/yahoo-title.json";
import { clearBucket, fakeFetch } from "./helpers";

const RAKUTEN = "https://openapi.rakuten.co.jp/services/api/BooksGame/Search/20170404";
const YAHOO = "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch";
const IGDB = "https://api.igdb.com/v4/games";
const TWITCH = "https://id.twitch.tv/oauth2/token";
const NOW = new Date("2026-12-03T10:00:00Z");

const jan = { kind: "jan", jan: "4902370550733" } as const;
const title = { kind: "title", title: "グランツーリスモ7" } as const;

function ctx(fetch: typeof globalThis.fetch): SourceContext {
  return { fetch, data: env.DATA, now: () => NOW };
}

afterEach(() => clearBucket(env.DATA));

describe("楽天", () => {
  const rakuten = createRakutenSource({ applicationId: "app-id-x", accessKey: "access-key-y" });

  test("JAN で引くと、正しいクエリで呼び、候補に直す", async () => {
    const fetch = fakeFetch({ [RAKUTEN]: () => Response.json(rakutenJan) });
    const candidates = await rakuten.search(jan, ctx(fetch));
    const url = new URL(fetch.calls[0].url);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      applicationId: "app-id-x",
      accessKey: "access-key-y",
      jan: "4902370550733",
      format: "json",
      formatVersion: "2",
      hits: "20",
      outOfStockFlag: "1",
    });
    expect(url.searchParams.has("title")).toBe(false);
    expect(candidates).toEqual([
      {
        source: "rakuten",
        sourceRef: "4902370550733",
        title: "ゼルダの伝説 ティアーズ オブ ザ キングダム",
        rawTitle: "ゼルダの伝説 ティアーズ オブ ザ キングダム",
        platformName: "Nintendo Switch",
        rawPlatform: "Nintendo Switch",
        jan: "4902370550733",
        imageUrl:
          "https://thumbnail.image.rakuten.co.jp/@0_mall/book/cabinet/0733/4902370550733.jpg?_ex=200x200",
        itemUrl: "https://books.rakuten.co.jp/rb/17262486/",
      },
    ]);
  });

  test("タイトルで引くと title を渡し、画像や JAN がないものも扱う", async () => {
    const fetch = fakeFetch({ [RAKUTEN]: () => Response.json(rakutenTitle) });
    const candidates = await rakuten.search(title, ctx(fetch));
    expect(new URL(fetch.calls[0].url).searchParams.get("title")).toBe("グランツーリスモ7");
    expect(candidates[0]).toMatchObject({
      platformName: "PlayStation 5",
      imageUrl: expect.stringContaining("_ex=120x120"),
    });
    expect(candidates[1]).toMatchObject({
      jan: null,
      imageUrl: null,
      sourceRef: "https://books.rakuten.co.jp/rb/16825511/",
      platformName: "PlayStation 4",
    });
  });

  test("referer を設定したときだけ Referer と Origin を付ける", async () => {
    const fetch = fakeFetch({ [RAKUTEN]: () => Response.json(rakutenJan) });
    await rakuten.search(jan, ctx(fetch));
    expect(fetch.calls[0].headers.get("referer")).toBeNull();
    expect(fetch.calls[0].headers.get("origin")).toBeNull();

    const withReferer = createRakutenSource({
      applicationId: "a",
      accessKey: "b",
      referer: "https://collection.example.com/",
    });
    await withReferer.search(jan, ctx(fetch));
    expect(fetch.calls[1].headers.get("referer")).toBe("https://collection.example.com/");
    expect(fetch.calls[1].headers.get("origin")).toBe("https://collection.example.com");
  });

  test("404 は候補なし", async () => {
    const fetch = fakeFetch({
      [RAKUTEN]: () =>
        Response.json({ error: "not_found", error_description: "not found" }, { status: 404 }),
    });
    expect(await rakuten.search(jan, ctx(fetch))).toEqual([]);
  });

  test("429 は rate_limited、500 は error", async () => {
    const limited = fakeFetch({ [RAKUTEN]: () => new Response("", { status: 429 }) });
    await expect(rakuten.search(jan, ctx(limited))).rejects.toMatchObject({ kind: "rate_limited" });
    const broken = fakeFetch({ [RAKUTEN]: () => new Response("", { status: 500 }) });
    await expect(rakuten.search(jan, ctx(broken))).rejects.toMatchObject({ kind: "error" });
  });

  test("JSON でない応答や通信の失敗は error", async () => {
    const html = fakeFetch({ [RAKUTEN]: () => new Response("<html>") });
    await expect(rakuten.search(jan, ctx(html))).rejects.toBeInstanceOf(SourceError);
    const down = fakeFetch({
      [RAKUTEN]: () => {
        throw new TypeError("network down");
      },
    });
    await expect(rakuten.search(jan, ctx(down))).rejects.toMatchObject({ kind: "error" });
  });

  test("エラーのメッセージにキーを含めない", async () => {
    const fetch = fakeFetch({
      [RAKUTEN]: (req) =>
        Response.json(
          { errors: { errorCode: 500, errorMessage: `bad ${req.url}` } },
          { status: 500 },
        ),
    });
    const err = await rakuten.search(jan, ctx(fetch)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect((err as Error).message).not.toContain("app-id-x");
    expect((err as Error).message).not.toContain("access-key-y");
  });

  test("キーが欠けていれば configured は false", () => {
    expect(rakuten.configured).toBe(true);
    expect(createRakutenSource({ applicationId: "a" }).configured).toBe(false);
    expect(createRakutenSource({ accessKey: "b" }).configured).toBe(false);
  });
});

// 版の目印（イシュー #77）
test("楽天・Yahoo!：版の目印は title に残し、rawTitle は取得元のまま", async () => {
  const raw = "【新品】【初回限定版】星降る丘 -Switch";
  const fetch = fakeFetch({
    [RAKUTEN]: () => Response.json({ Items: [{ title: raw, jan: "4902370550733" }] }),
    [YAHOO]: () => Response.json({ hits: [{ name: raw, code: "shop_1" }] }),
  });
  const sources = [
    createRakutenSource({ applicationId: "app-id-x", accessKey: "access-key-y" }),
    createYahooSource({ clientId: "client-id-z" }),
  ];
  for (const source of sources) {
    expect(await source.search(title, ctx(fetch))).toMatchObject([
      { title: "【初回限定版】星降る丘 -Switch", rawTitle: raw },
    ]);
  }
});

describe("Yahoo!", () => {
  const yahoo = createYahooSource({ clientId: "client-id-z" });

  test("JAN で引くと、正しいクエリで呼ぶ", async () => {
    const fetch = fakeFetch({ [YAHOO]: () => Response.json(yahooJan) });
    await yahoo.search(jan, ctx(fetch));
    const params = Object.fromEntries(new URL(fetch.calls[0].url).searchParams);
    expect(params).toMatchObject({
      appid: "client-id-z",
      jan_code: "4902370550733",
      results: "30",
      image_size: "600",
    });
    expect(params.query).toBeUndefined();
  });

  test("同じ JAN の商品が何件あっても候補は1つ", async () => {
    const fetch = fakeFetch({ [YAHOO]: () => Response.json(yahooJan) });
    const candidates = await yahoo.search(jan, ctx(fetch));
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toEqual({
      source: "yahoo",
      sourceRef: "shop-a_4902370550733",
      title: "ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch",
      rawTitle: "【新品】【送料無料】ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch",
      platformName: "Nintendo Switch",
      rawPlatform: null,
      jan: "4902370550733",
      imageUrl: "https://item-shopping.c.yimg.jp/i/n/shop-a_4902370550733",
      itemUrl: "https://store.shopping.yahoo.co.jp/shop-a/4902370550733.html",
    });
  });

  test("janCode が空文字なら jan は null、code で重複を除く", async () => {
    const fetch = fakeFetch({ [YAHOO]: () => Response.json(yahooTitle) });
    const candidates = await yahoo.search(title, ctx(fetch));
    expect(new URL(fetch.calls[0].url).searchParams.get("query")).toBe("グランツーリスモ7");
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({
      jan: null,
      sourceRef: "shop-a_gt7",
      title: "グランツーリスモ7 PS5",
      platformName: "PlayStation 5",
      imageUrl: "https://item-shopping.c.yimg.jp/i/g/shop-a_gt7",
    });
    expect(candidates[1]).toMatchObject({ jan: "4948872311649", platformName: "PlayStation 4" });
  });

  test("候補は最大10件", async () => {
    const hits = Array.from({ length: 15 }, (_, i) => ({
      name: `ソフト${i}`,
      code: `s_${i}`,
      janCode: String(4900000000000 + i),
      url: `https://store.shopping.yahoo.co.jp/s/${i}.html`,
      image: { medium: "" },
    }));
    const fetch = fakeFetch({ [YAHOO]: () => Response.json({ hits }) });
    expect(await yahoo.search(title, ctx(fetch))).toHaveLength(10);
  });

  test("429 は rate_limited", async () => {
    const fetch = fakeFetch({ [YAHOO]: () => new Response("", { status: 429 }) });
    await expect(yahoo.search(jan, ctx(fetch))).rejects.toMatchObject({ kind: "rate_limited" });
  });

  test("キーがなければ configured は false", () => {
    expect(yahoo.configured).toBe(true);
    expect(createYahooSource({}).configured).toBe(false);
  });
});

describe("IGDB", () => {
  const igdb = createIgdbSource({ clientId: "igdb-client", clientSecret: "igdb-secret" });
  const tokenResponse = () =>
    Response.json({ access_token: "new-token", expires_in: 5_000_000, token_type: "bearer" });

  test("JAN は対応しない", () => {
    expect(igdb.supports(jan)).toBe(false);
    expect(igdb.supports(title)).toBe(true);
  });

  test("トークンがなければ取り直して DATA に保存し、検索で使う", async () => {
    const fetch = fakeFetch({
      [TWITCH]: tokenResponse,
      [IGDB]: (req) => {
        expect(req.method).toBe("POST");
        expect(req.headers.get("client-id")).toBe("igdb-client");
        expect(req.headers.get("authorization")).toBe("Bearer new-token");
        return Response.json(igdbGames);
      },
    });
    const candidates = await igdb.search({ kind: "title", title: "zelda" }, ctx(fetch));
    const tokenUrl = new URL(fetch.calls[0].url);
    expect(fetch.calls[0].method).toBe("POST");
    expect(Object.fromEntries(tokenUrl.searchParams)).toEqual({
      client_id: "igdb-client",
      client_secret: "igdb-secret",
      grant_type: "client_credentials",
    });
    const saved = await (await env.DATA.get("state/igdb-token.json"))!.json();
    expect(saved).toEqual({
      accessToken: "new-token",
      expiresAt: new Date(NOW.getTime() + 5_000_000_000).toISOString(),
    });
    expect(candidates[0]).toEqual({
      source: "igdb",
      sourceRef: "119388",
      title: "The Legend of Zelda: Tears of the Kingdom",
      rawTitle: "The Legend of Zelda: Tears of the Kingdom",
      platformName: "Nintendo Switch",
      rawPlatform: "Nintendo Switch",
      jan: null,
      imageUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big/co5vmg.jpg",
      itemUrl: null,
    });
    expect(candidates[1]).toMatchObject({
      platformName: null,
      rawPlatform: "PC (Microsoft Windows), PlayStation 4, Xbox One",
    });
    expect(candidates[2]).toMatchObject({ imageUrl: null, platformName: null });
  });

  test("保存したトークンが有効ならトークンの取得を呼ばない", async () => {
    await env.DATA.put(
      "state/igdb-token.json",
      JSON.stringify({ accessToken: "saved-token", expiresAt: "2027-01-01T00:00:00.000Z" }),
    );
    const fetch = fakeFetch({
      [IGDB]: (req) => {
        expect(req.headers.get("authorization")).toBe("Bearer saved-token");
        return Response.json([]);
      },
    });
    expect(await igdb.search(title, ctx(fetch))).toEqual([]);
    expect(fetch.calls).toHaveLength(1);
  });

  test("残り1日を切ったトークンは取り直す", async () => {
    await env.DATA.put(
      "state/igdb-token.json",
      JSON.stringify({ accessToken: "old", expiresAt: "2026-12-04T09:00:00.000Z" }),
    );
    const fetch = fakeFetch({ [TWITCH]: tokenResponse, [IGDB]: () => Response.json([]) });
    await igdb.search(title, ctx(fetch));
    expect(fetch.calls[0].url).toContain(TWITCH);
  });

  test("401 なら1回だけトークンを取り直してやり直す", async () => {
    await env.DATA.put(
      "state/igdb-token.json",
      JSON.stringify({ accessToken: "revoked", expiresAt: "2027-01-01T00:00:00.000Z" }),
    );
    let searches = 0;
    const fetch = fakeFetch({
      [TWITCH]: tokenResponse,
      [IGDB]: (req) => {
        searches++;
        return req.headers.get("authorization") === "Bearer new-token"
          ? Response.json([])
          : new Response("", { status: 401 });
      },
    });
    expect(await igdb.search(title, ctx(fetch))).toEqual([]);
    expect(searches).toBe(2);

    const alwaysUnauthorized = fakeFetch({
      [TWITCH]: tokenResponse,
      [IGDB]: () => new Response("", { status: 401 }),
    });
    await expect(igdb.search(title, ctx(alwaysUnauthorized))).rejects.toMatchObject({
      kind: "error",
    });
    expect(alwaysUnauthorized.calls.filter((r) => r.url.startsWith(IGDB))).toHaveLength(2);
  });

  test("タイトルの引用符をエスケープする", async () => {
    const fetch = fakeFetch({ [TWITCH]: tokenResponse, [IGDB]: () => Response.json([]) });
    await igdb.search({ kind: "title", title: 'Tom "Clancy" \\ x' }, ctx(fetch));
    const body = await fetch.calls[1].text();
    expect(body).toContain('search "Tom \\"Clancy\\" \\\\ x";');
    expect(body).toContain("fields name,cover.image_id,platforms.name;");
    expect(body).toContain("limit 10;");
  });

  test("エラーのメッセージに Client Secret を含めない", async () => {
    const fetch = fakeFetch({ [TWITCH]: () => new Response("", { status: 400 }) });
    const err = await igdb.search(title, ctx(fetch)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect((err as Error).message).not.toContain("igdb-secret");
  });

  test("キーが欠けていれば configured は false", () => {
    expect(igdb.configured).toBe(true);
    expect(createIgdbSource({ clientId: "a" }).configured).toBe(false);
  });
});
