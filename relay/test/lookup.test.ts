import { env } from "cloudflare:test";
import type { Candidate, SourceId } from "../src/api-types";
import { createApp } from "../src/app";
import { lookup, parseSources } from "../src/sources/lookup";
import { SourceError, type LookupQuery, type SourceAdapter } from "../src/sources/types";
import { authHeaders, fakeFetch, testDeps } from "./helpers";

function candidate(source: SourceId, title: string, platformName: string | null = null): Candidate {
  return {
    source,
    sourceRef: `${source}-${title}`,
    title,
    rawTitle: title,
    platformName,
    rawPlatform: null,
    jan: null,
    imageUrl: null,
    itemUrl: null,
  };
}

type Behavior = Candidate[] | SourceError | Error;

function fakeSource(
  id: SourceId,
  behavior: Behavior,
  opts: { configured?: boolean; titleOnly?: boolean } = {},
): SourceAdapter & { queries: LookupQuery[] } {
  const queries: LookupQuery[] = [];
  return {
    id,
    configured: opts.configured ?? true,
    supports: (q) => !(opts.titleOnly && q.kind === "jan"),
    queries,
    async search(q) {
      queries.push(q);
      if (behavior instanceof Error) throw behavior;
      return behavior;
    },
  };
}

const ctx = { fetch: fakeFetch({}), data: env.DATA, now: () => new Date() };
const jan: LookupQuery = { kind: "jan", jan: "4902370550733" };
const title: LookupQuery = { kind: "title", title: "ゼルダ" };
const ORDER: SourceId[] = ["rakuten", "yahoo", "igdb"];

describe("lookup", () => {
  test("JAN は楽天→Yahoo! の順で、見つかった時点で止める", async () => {
    const igdb = fakeSource("igdb", [candidate("igdb", "x")], { titleOnly: true });
    const res = await lookup(jan, {
      adapters: [fakeSource("rakuten", []), fakeSource("yahoo", [candidate("yahoo", "y")]), igdb],
      order: ORDER,
      all: false,
      ctx,
    });
    expect(res.attempts).toEqual([
      { source: "rakuten", status: "empty" },
      { source: "yahoo", status: "found" },
    ]);
    expect(res.candidates.map((c) => c.title)).toEqual(["y"]);
    expect(igdb.queries).toHaveLength(0);
  });

  test("タイトルは楽天→Yahoo!→IGDB の順に試す", async () => {
    const res = await lookup(title, {
      adapters: [
        fakeSource("igdb", [candidate("igdb", "i")], { titleOnly: true }),
        fakeSource("yahoo", []),
        fakeSource("rakuten", []),
      ],
      order: ORDER,
      all: false,
      ctx,
    });
    expect(res.attempts.map((a) => a.source)).toEqual(["rakuten", "yahoo", "igdb"]);
    expect(res.attempts[2].status).toBe("found");
  });

  test("JAN では IGDB を unsupported として記録する", async () => {
    const igdb = fakeSource("igdb", [], { titleOnly: true });
    const res = await lookup(jan, {
      adapters: [fakeSource("rakuten", []), fakeSource("yahoo", []), igdb],
      order: ORDER,
      all: true,
      ctx,
    });
    expect(res.attempts[2]).toEqual({ source: "igdb", status: "unsupported" });
    expect(igdb.queries).toHaveLength(0);
  });

  test("キーのない取得元は not_configured で飛ばす", async () => {
    const rakuten = fakeSource("rakuten", [candidate("rakuten", "r")], { configured: false });
    const res = await lookup(jan, {
      adapters: [rakuten, fakeSource("yahoo", [candidate("yahoo", "y")])],
      order: ORDER,
      all: false,
      ctx,
    });
    expect(res.attempts).toEqual([
      { source: "rakuten", status: "not_configured" },
      { source: "yahoo", status: "found" },
    ]);
    expect(rakuten.queries).toHaveLength(0);
  });

  test("rate_limited や error でも次の取得元へ進む", async () => {
    const res = await lookup(title, {
      adapters: [
        fakeSource("rakuten", new SourceError("rate_limited", "limit")),
        fakeSource("yahoo", new TypeError("boom")),
        fakeSource("igdb", [candidate("igdb", "i")], { titleOnly: true }),
      ],
      order: ORDER,
      all: false,
      ctx,
    });
    expect(res.attempts).toEqual([
      { source: "rakuten", status: "rate_limited" },
      { source: "yahoo", status: "error" },
      { source: "igdb", status: "found" },
    ]);
  });

  test("sources の順を守る（yahoo,rakuten なら Yahoo! が先）", async () => {
    const res = await lookup(jan, {
      adapters: [
        fakeSource("rakuten", [candidate("rakuten", "r")]),
        fakeSource("yahoo", [candidate("yahoo", "y")]),
      ],
      order: ["yahoo", "rakuten"],
      all: false,
      ctx,
    });
    expect(res.attempts).toEqual([{ source: "yahoo", status: "found" }]);
  });

  test("all=true なら見つかっても止めない", async () => {
    const res = await lookup(jan, {
      adapters: [
        fakeSource("rakuten", [candidate("rakuten", "r")]),
        fakeSource("yahoo", [candidate("yahoo", "y")]),
      ],
      order: ["rakuten", "yahoo"],
      all: true,
      ctx,
    });
    expect(res.candidates.map((c) => c.title)).toEqual(["r", "y"]);
  });

  test("platform に一致する候補を先に並べ、ほかは消さない", async () => {
    const res = await lookup(title, {
      adapters: [
        fakeSource("rakuten", [
          candidate("rakuten", "a", "PlayStation 4"),
          candidate("rakuten", "b", "Nintendo Switch"),
          candidate("rakuten", "c", null),
          candidate("rakuten", "d", "Nintendo Switch"),
        ]),
      ],
      order: ["rakuten"],
      all: false,
      platform: "Nintendo Switch",
      ctx,
    });
    expect(res.candidates.map((c) => c.title)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("parseSources", () => {
  test("省略なら既定の順", () => expect(parseSources(undefined)).toEqual(ORDER));
  test("並びを読み、重複は最初だけ残す", () =>
    expect(parseSources("yahoo, rakuten,yahoo")).toEqual(["yahoo", "rakuten"]));
  test("知らない名前があれば null", () => expect(parseSources("rakuten,amazon")).toBeNull());
  test("空なら null", () => expect(parseSources("")).toBeNull());
});

describe("GET /lookup", () => {
  function appWith(adapters: SourceAdapter[]) {
    return createApp(testDeps({ sources: adapters }));
  }

  test("全角の JAN は直した JAN で検索する", async () => {
    const rakuten = fakeSource("rakuten", [candidate("rakuten", "r")]);
    const res = await appWith([rakuten]).request(
      `/lookup?jan=${encodeURIComponent("４９０２３７０５５０７３３")}`,
      { headers: authHeaders() },
      env,
    );
    expect(res.status).toBe(200);
    expect(rakuten.queries).toEqual([{ kind: "jan", jan: "4902370550733" }]);
    expect(await res.json()).toEqual({
      candidates: [candidate("rakuten", "r")],
      attempts: [{ source: "rakuten", status: "found" }],
    });
  });

  test("title・platform・sources・all を渡す", async () => {
    const rakuten = fakeSource("rakuten", [candidate("rakuten", "r", "PlayStation 5")]);
    const yahoo = fakeSource("yahoo", [candidate("yahoo", "y", "Nintendo Switch")]);
    const q = new URLSearchParams({
      title: "　ゼルダ ",
      platform: "Nintendo Switch",
      sources: "rakuten,yahoo",
      all: "1",
    });
    const res = await appWith([rakuten, yahoo]).request(
      `/lookup?${q}`,
      { headers: authHeaders() },
      env,
    );
    expect(rakuten.queries).toEqual([{ kind: "title", title: "ゼルダ" }]);
    const body = (await res.json()) as { candidates: Candidate[] };
    expect(body.candidates.map((c) => c.title)).toEqual(["y", "r"]);
  });

  test("jan と title が両方あれば jan を使う", async () => {
    const rakuten = fakeSource("rakuten", []);
    await appWith([rakuten]).request(
      "/lookup?jan=4902370550733&title=zelda",
      { headers: authHeaders() },
      env,
    );
    expect(rakuten.queries[0].kind).toBe("jan");
  });

  test.each([
    ["/lookup", "なにもない"],
    ["/lookup?jan=12345", "JAN の桁が違う"],
    ["/lookup?title=%20%20", "タイトルが空"],
    ["/lookup?jan=4902370550733&sources=amazon", "知らない取得元"],
  ])("%s（%s）は 400 invalid_query", async (path) => {
    const res = await appWith([]).request(path, { headers: authHeaders() }, env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "invalid_query", message: expect.any(String) },
    });
  });

  test("ログインしていなければ 401", async () => {
    const res = await appWith([]).request("/lookup?jan=4902370550733", {}, env);
    expect(res.status).toBe(401);
  });
});
