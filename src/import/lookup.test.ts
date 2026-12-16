import type { Candidate, LookupResponse } from "../../relay/src/api-types";
import type { Platform } from "@/collection/types";
import { RelayError, type LookupRequest, type RelayApi } from "@/relay/client";
import type { ImportRow } from "./mapping";
import {
  classifyLookup,
  LookupStopped,
  runLookups,
  sleepUnless,
  type LookupResult,
} from "./lookup";

const platforms: Platform[] = [
  { id: "ds", name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 1 },
  { id: "3ds", name: "ニンテンドー3DS", shortLabel: "3DS", color: "red", sortOrder: 2 },
];

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  rowNumber: 2,
  title: "星のカービィ",
  platformId: "ds",
  jan: null,
  condition: 3,
  hasBox: true,
  hasManual: false,
  memo: "",
  count: 1,
  ...over,
});

const candidate = (title: string, platformName: string | null, over: Partial<Candidate> = {}) =>
  ({
    source: "rakuten",
    sourceRef: title,
    title,
    rawTitle: title,
    platformName,
    rawPlatform: platformName,
    jan: null,
    imageUrl: null,
    itemUrl: null,
    ...over,
  }) satisfies Candidate;

const response = (
  candidates: Candidate[],
  attempts: LookupResponse["attempts"] = [
    { source: "rakuten", status: candidates.length ? "found" : "empty" },
  ],
): LookupResponse => ({ candidates, attempts });

describe("classifyLookup", () => {
  test("同じ機種の候補が1件なら found", () => {
    const c = candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS");
    expect(
      classifyLookup(
        response([c, candidate("星のカービィ ロボボプラネット", "ニンテンドー3DS")]),
        row(),
        platforms,
      ),
    ).toEqual({ status: "found", candidates: [c] });
  });

  test("同じ機種の候補が複数でも、タイトルが同じものが1件なら found", () => {
    const exact = candidate("星のカービィ【ニンテンドーDS】", "ニンテンドーDS");
    expect(
      classifyLookup(
        response([candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS"), exact]),
        row(),
        platforms,
      ),
    ).toEqual({ status: "found", candidates: [exact] });
  });

  test("機種の語が付いた候補（-DS）も、それを除いたタイトルが同じなら found", () => {
    const exact = candidate("星のカービィ -DS", "ニンテンドーDS");
    expect(
      classifyLookup(
        response([candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS"), exact]),
        row(),
        platforms,
      ),
    ).toEqual({ status: "found", candidates: [exact] });
  });

  test("行のタイトルに全角の機種の語（－ＤＳ）が付いていても、タイトルが同じ候補なら found", () => {
    const exact = candidate("星のカービィ", "ニンテンドーDS");
    expect(
      classifyLookup(
        response([candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS"), exact]),
        row({ title: "星のカービィ －ＤＳ" }),
        platforms,
      ),
    ).toEqual({ status: "found", candidates: [exact] });
  });

  test("タイトルを含む続編だけが似ていても、完全に同じでなければ自動で選ばない", () => {
    const sequel = candidate("星のカービィ2", "ニンテンドーDS");
    const other = candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS");
    expect(classifyLookup(response([other, sequel]), row(), platforms)).toEqual({
      status: "multiple",
      candidates: [other, sequel],
    });
  });

  test("同じ機種の候補が複数なら multiple（タイトルが同じものが先）", () => {
    const a = candidate("星のカービィ 参上！ドロッチェ団", "ニンテンドーDS");
    const b = candidate("星のカービィ", "ニンテンドーDS");
    const c = candidate("星のカービィ", "ニンテンドーDS", { sourceRef: "other" });
    expect(classifyLookup(response([a, b, c]), row(), platforms)).toEqual({
      status: "multiple",
      candidates: [b, c, a],
    });
  });

  describe("CSV のタイトルに版の目印があるとき（イシュー #77）", () => {
    const normal = candidate("星のカービィ 通常版", "ニンテンドーDS");
    const limited = candidate("【限定版】星のカービィ", "ニンテンドーDS");
    const plain = candidate("星のカービィ", "ニンテンドーDS");
    const csv = row({ title: "星のカービィ 限定版" });

    test("版の名前が違う候補しかなければ、1件でも自動で選ばない", () => {
      expect(classifyLookup(response([normal]), csv, platforms)).toEqual({
        status: "multiple",
        candidates: [normal],
      });
    });

    test("版の名前が同じ候補が1件なら found", () => {
      expect(classifyLookup(response([normal, plain, limited]), csv, platforms)).toEqual({
        status: "found",
        candidates: [limited],
      });
    });

    test("候補に版の目印がなければ、食い違いにしない", () => {
      expect(classifyLookup(response([plain]), csv, platforms).status).toBe("found");
    });

    test("JAN で探した行は、版の名前が違っても found", () => {
      expect(
        classifyLookup(response([normal]), { ...csv, jan: "4902370548495" }, platforms).status,
      ).toBe("found");
    });

    test("CSV に版の目印がなく、通常版と限定版の候補があれば選んでもらう", () => {
      expect(classifyLookup(response([normal, limited]), row(), platforms).status).toBe("multiple");
    });
  });

  test("別の機種の候補しかなければ not_found", () => {
    expect(
      classifyLookup(response([candidate("星のカービィ", "ニンテンドー3DS")]), row(), platforms),
    ).toEqual({ status: "not_found" });
  });

  test("同じ機種の候補がなければ、機種の分からない候補を対象にする", () => {
    const unknown = candidate("Kirby", null);
    expect(
      classifyLookup(
        response([candidate("星のカービィ", "ニンテンドー3DS"), unknown]),
        row(),
        platforms,
      ),
    ).toEqual({ status: "found", candidates: [unknown] });
  });

  test("候補がなく、取得元がすべて error なら error", () => {
    const result = classifyLookup(
      response(
        [],
        [
          { source: "rakuten", status: "error" },
          { source: "yahoo", status: "error" },
          { source: "igdb", status: "not_configured" },
        ],
      ),
      row(),
      platforms,
    );
    expect(result.status).toBe("error");
  });

  test("候補がなく、どれかの取得元が empty なら not_found", () => {
    const result = classifyLookup(
      response(
        [],
        [
          { source: "rakuten", status: "error" },
          { source: "yahoo", status: "empty" },
        ],
      ),
      row(),
      platforms,
    );
    expect(result).toEqual({ status: "not_found" });
  });

  test("候補がなく、どれかの取得元が rate_limited なら、ほかが empty でも理由を付けて error", () => {
    const result = classifyLookup(
      response(
        [],
        [
          { source: "yahoo", status: "empty" },
          { source: "rakuten", status: "rate_limited" },
        ],
      ),
      row(),
      platforms,
    );
    expect(result).toEqual({
      status: "error",
      message:
        "楽天が回数の制限にかかりました。少し待ってから、失敗した行をもう一度問い合わせてください",
    });
  });

  test("rate_limited の取得元が複数なら、名前を「・」でつなぐ", () => {
    const result = classifyLookup(
      response(
        [],
        [
          { source: "rakuten", status: "rate_limited" },
          { source: "yahoo", status: "rate_limited" },
        ],
      ),
      row(),
      platforms,
    );
    expect(result).toMatchObject({ message: expect.stringMatching(/^楽天・Yahoo!が回数の制限/) });
  });
});

describe("runLookups", () => {
  // 偽の時計。sleep は待った ms を記録して時計を進め、lookup は1回 200ms かかる
  function setup(
    handler: (req: LookupRequest, call: number) => LookupResponse | Promise<LookupResponse>,
  ) {
    let clock = 0;
    const sleeps: number[] = [];
    const calls: LookupRequest[] = [];
    const results: [number, LookupResult][] = [];
    const relay = {
      lookup: vi.fn(async (req: LookupRequest) => {
        calls.push(req);
        clock += 200;
        return handler(req, calls.length);
      }),
      fetchImage: vi.fn(),
      uploadImage: vi.fn(),
      signImages: vi.fn(),
      backupStatus: vi.fn(),
    } satisfies RelayApi;
    const controller = new AbortController();
    // 実行をまたいで使う、最後に呼び出しを始めた時刻
    const pace = { lastStart: null as number | null };
    const run = (rows: ImportRow[]) =>
      runLookups({
        rows,
        platforms,
        relay,
        sources: ["yahoo", "rakuten"],
        sleep: async (ms) => {
          sleeps.push(ms);
          clock += ms;
        },
        now: () => clock,
        signal: controller.signal,
        pace,
        onResult: (rowNumber, result) => results.push([rowNumber, result]),
      });
    return { run, sleeps, calls, results, controller };
  }

  test("JAN があれば jan、なければ title で、platform と sources を付けて順に呼ぶ", async () => {
    const t = setup(() => response([]));
    await t.run([row({ jan: "4902370548495" }), row({ rowNumber: 3, platformId: "3ds" })]);
    expect(t.calls).toEqual([
      { jan: "4902370548495", platform: "ニンテンドーDS", sources: ["yahoo", "rakuten"] },
      { title: "星のカービィ", platform: "ニンテンドー3DS", sources: ["yahoo", "rakuten"] },
    ]);
    expect(t.results).toEqual([
      [2, { status: "not_found" }],
      [3, { status: "not_found" }],
    ]);
  });

  test("前の呼び出しを始めてから 1000ms あける", async () => {
    const t = setup(() => response([]));
    await t.run([row(), row({ rowNumber: 3 }), row({ rowNumber: 4 })]);
    expect(t.sleeps).toEqual([800, 800]);
  });

  test("前の実行で最後に呼び出してからも 1000ms あける", async () => {
    const t = setup(() => response([]));
    await t.run([row()]);
    await t.run([row({ rowNumber: 3 })]);
    expect(t.calls).toHaveLength(2);
    expect(t.sleeps).toEqual([800]);
  });

  test("応答を待つ間に中断されたら、その結果は渡さない", async () => {
    const t = setup(() => {
      t.controller.abort();
      return response([]);
    });
    await t.run([row(), row({ rowNumber: 3 })]);
    expect(t.calls).toHaveLength(1);
    expect(t.results).toEqual([]);
  });

  test("rate_limited で候補がなければ 5000ms 待って同じ行をやり直す", async () => {
    const found = candidate("星のカービィ", "ニンテンドーDS");
    const t = setup((_, call) =>
      call === 1
        ? response([], [{ source: "rakuten", status: "rate_limited" }])
        : response([found]),
    );
    await t.run([row()]);
    expect(t.calls).toHaveLength(2);
    expect(t.sleeps).toEqual([5000]);
    expect(t.results).toEqual([[2, { status: "found", candidates: [found] }]]);
  });

  test("rate_limited が続けば3回やり直した後に error", async () => {
    const t = setup(() => response([], [{ source: "rakuten", status: "rate_limited" }]));
    await t.run([row()]);
    expect(t.calls).toHaveLength(4);
    expect(t.results[0][1].status).toBe("error");
  });

  test("rate_limited のやり直しが尽きたら、別の取得元が empty でも not_found にせず error", async () => {
    const t = setup(() =>
      response(
        [],
        [
          { source: "yahoo", status: "empty" },
          { source: "rakuten", status: "rate_limited" },
        ],
      ),
    );
    await t.run([row()]);
    expect(t.calls).toHaveLength(4);
    expect(t.results[0][1].status).toBe("error");
  });

  test("503 を3回やり直しても失敗なら error にして次の行へ進む", async () => {
    const t = setup((req) => {
      if ("title" in req && req.title === "星のカービィ") {
        throw new RelayError("auth_unavailable", "少し待ってください", 503);
      }
      return response([]);
    });
    await t.run([row(), row({ rowNumber: 3, title: "月" })]);
    expect(t.calls).toHaveLength(5);
    expect(t.sleeps).toEqual([5000, 5000, 5000, 800]);
    expect(t.results).toEqual([
      [2, { status: "error", message: "少し待ってください" }],
      [3, { status: "not_found" }],
    ]);
  });

  test("通信の失敗もやり直し、次の呼び出しで成功すればその結果", async () => {
    const t = setup((_, call) => {
      if (call === 1) throw new RelayError("network_error", "中継役に接続できませんでした", 0);
      return response([]);
    });
    await t.run([row()]);
    expect(t.results).toEqual([[2, { status: "not_found" }]]);
  });

  test("400 はやり直さずに error", async () => {
    const t = setup(() => {
      throw new RelayError("invalid_query", "検索語が正しくありません", 400);
    });
    await t.run([row()]);
    expect(t.calls).toHaveLength(1);
    expect(t.results).toEqual([[2, { status: "error", message: "検索語が正しくありません" }]]);
  });

  test("401 なら LookupStopped を投げ、後の行は呼ばない", async () => {
    const t = setup(() => {
      throw new RelayError("unauthorized", "ログインし直してください", 401);
    });
    await expect(t.run([row(), row({ rowNumber: 3 })])).rejects.toBeInstanceOf(LookupStopped);
    expect(t.calls).toHaveLength(1);
    expect(t.results).toEqual([]);
  });

  test("100文字を超えるタイトルは呼ばずに not_found", async () => {
    const t = setup(() => response([]));
    await t.run([row({ title: "あ".repeat(101) })]);
    expect(t.calls).toHaveLength(0);
    expect(t.results).toEqual([[2, { status: "not_found" }]]);
  });

  test("長さは中継役と同じく、NFKC にした後の文字数で数える", async () => {
    const t = setup(() => response([]));
    // 「㍿」は NFKC で「株式会社」になり 101 文字。絵文字は UTF-16 では2つ分だが1文字
    await t.run([
      row({ title: `${"あ".repeat(97)}㍿` }),
      row({ rowNumber: 3, title: "🎮".repeat(60) }),
    ]);
    expect(t.calls).toEqual([
      { title: "🎮".repeat(60), platform: "ニンテンドーDS", sources: ["yahoo", "rakuten"] },
    ]);
    expect(t.results.map(([n]) => n)).toEqual([2, 3]);
  });

  test("中断したら次の行の前で止まる", async () => {
    const t = setup(() => response([]));
    const rows = [row(), row({ rowNumber: 3 })];
    const done = runLookupsAbortingAfterFirst(t, rows);
    await done;
    expect(t.calls).toHaveLength(1);
  });

  async function runLookupsAbortingAfterFirst(t: ReturnType<typeof setup>, rows: ImportRow[]) {
    const original = t.results.push.bind(t.results);
    t.results.push = (...items) => {
      t.controller.abort();
      return original(...items);
    };
    await t.run(rows);
  }
});

describe("sleepUnless", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("待ち終えたら、中断のリスナーを外す", async () => {
    const controller = new AbortController();
    const add = vi.spyOn(controller.signal, "addEventListener");
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const done = sleepUnless(controller.signal)(1000);
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(remove).toHaveBeenCalledWith("abort", add.mock.calls[0][1]);
  });

  test("すでに中断されていたら、待たずに解決する", async () => {
    const controller = new AbortController();
    controller.abort();
    let resolved = false;
    void sleepUnless(controller.signal)(1000).then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(true);
  });

  test("中断されたら、待ち時間の前に解決する", async () => {
    const controller = new AbortController();
    let resolved = false;
    void sleepUnless(controller.signal)(1000).then(() => (resolved = true));
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(true);
  });
});
