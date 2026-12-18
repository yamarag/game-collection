import type { Candidate } from "../../relay/src/api-types";
import { collection, work } from "@/collection/testHelpers";
import type { Collection } from "@/collection/types";
import type { LookupResult } from "./lookup";
import type { ImportRow } from "./mapping";
import * as matching from "@/register/matching";
import {
  csvTitleCleaned,
  initialDecision,
  isSameEdition,
  NEW_WORK,
  planImport,
  resolveRow,
  rowWorkChoice,
  type RowDecision,
} from "./plan";

// 呼んだ回数を数えるため、中身はそのままで包む
vi.mock("@/register/matching", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/register/matching")>();
  return {
    ...actual,
    titleKey: vi.fn(actual.titleKey),
    registrationTargets: vi.fn(actual.registrationTargets),
  };
});

const row = (rowNumber: number, over: Partial<ImportRow> = {}): ImportRow => ({
  rowNumber,
  title: "星降る丘",
  platformId: "sw",
  jan: null,
  condition: 3,
  hasBox: true,
  hasManual: false,
  memo: "",
  count: 1,
  ...over,
});

const candidate = (over: Partial<Candidate> = {}): Candidate => ({
  source: "yahoo",
  sourceRef: "y-1",
  title: "星降る丘 【Switch】",
  rawTitle: "星降る丘 【Switch】",
  platformName: "Nintendo Switch",
  rawPlatform: "Switch",
  jan: "4902370548495",
  imageUrl: "https://img.test/1.jpg",
  itemUrl: null,
  ...over,
});

const found = (c = candidate()): LookupResult => ({ status: "found", candidates: [c] });

// 所持品の版に JAN を付ける
function withJan(c: Collection, editionId: string, jan: string): Collection {
  return {
    ...c,
    works: c.works.map((w) => ({
      ...w,
      editions: w.editions.map((e) => (e.id === editionId ? { ...e, jan } : e)),
    })),
  };
}

const empty = collection([]);

describe("resolveRow", () => {
  test("候補を使うと、機種の語を除いた候補のタイトル・JAN・画像・取得元", () => {
    expect(resolveRow(row(2), found(), 0)).toEqual({
      title: "星降る丘",
      platformId: "sw",
      editionName: null,
      jan: "4902370548495",
      source: "yahoo",
      sourceRef: "y-1",
      imageUrl: "https://img.test/1.jpg",
    });
  });

  test("候補に JAN がなければ CSV の JAN", () => {
    expect(resolveRow(row(2, { jan: "12345678" }), found(candidate({ jan: null })), 0)?.jan).toBe(
      "12345678",
    );
  });

  test("csv は CSV の内容と manual", () => {
    expect(resolveRow(row(2, { title: "ほしふる" }), found(), "csv")).toEqual({
      title: "ほしふる",
      platformId: "sw",
      editionName: null,
      jan: null,
      source: "manual",
      sourceRef: null,
      imageUrl: null,
    });
  });

  test("版の名前は候補のもの。なければ CSV のタイトルのもの", () => {
    const csv = row(2, { title: "星降る丘 限定版" });
    expect(
      resolveRow(csv, found(candidate({ title: "【初回限定版】星降る丘 -Switch" })), 0),
    ).toMatchObject({ title: "星降る丘", editionName: "初回限定版" });
    expect(resolveRow(csv, found(), 0)).toMatchObject({
      title: "星降る丘",
      editionName: "限定版",
    });
  });

  // イシュー #107
  test("csv も版の目印を版の名前に分け、機種の語を除く", () => {
    expect(resolveRow(row(2, { title: "星降る丘 限定版 -Switch" }), found(), "csv")).toMatchObject({
      title: "星降る丘",
      editionName: "限定版",
    });
    expect(
      resolveRow(row(2, { title: "大乱闘スマッシュブラザーズ for Nintendo 3DS" }), found(), "csv")
        ?.title,
    ).toBe("大乱闘スマッシュブラザーズ");
  });

  test("csv で機種の語を除いた後に末尾に来る版の語も、版の名前に分ける", () => {
    expect(resolveRow(row(2, { title: "星降る丘 the Best -PS2" }), found(), "csv")).toMatchObject({
      title: "星降る丘",
      editionName: "the Best",
    });
  });

  test("csvTitleCleaned：機種の語を除いたときだけ true。版の目印や空白の違いだけなら false", () => {
    expect(csvTitleCleaned("大乱闘スマッシュブラザーズ for Nintendo 3DS")).toBe(true);
    expect(csvTitleCleaned("星降る丘 the Best -PS2")).toBe(true);
    expect(csvTitleCleaned("星降る丘 限定版")).toBe(false);
    expect(csvTitleCleaned("星降る  丘")).toBe(false);
  });

  test("未選択と飛ばすは null", () => {
    expect(resolveRow(row(2), found(), null)).toBeNull();
    expect(resolveRow(row(2), found(), "skip")).toBeNull();
  });
});

test("initialDecision：found は候補 0、multiple は未選択、not_found と error は csv", () => {
  expect(initialDecision(found()).candidate).toBe(0);
  expect(
    initialDecision({ status: "multiple", candidates: [candidate(), candidate()] }).candidate,
  ).toBeNull();
  expect(initialDecision({ status: "not_found" }).candidate).toBe("csv");
  expect(initialDecision({ status: "error", message: "x" }).candidate).toBe("csv");
  expect(initialDecision(undefined)).toEqual({ candidate: "csv", duplicate: "skip", workId: null });
});

describe("isSameEdition", () => {
  const a = { platformId: "sw", jan: null, title: "逆転裁判" };
  test("JAN が同じなら同じ版", () => {
    expect(isSameEdition({ ...a, jan: "1" }, { ...a, title: "別", jan: "1" })).toBe(true);
  });
  test("JAN が両方あって違えば別の版", () => {
    expect(isSameEdition({ ...a, jan: "1" }, { ...a, jan: "2" })).toBe(false);
  });
  test("JAN がなければ、同じ機種で比べる形のタイトルが同じなら同じ版", () => {
    expect(isSameEdition(a, { ...a, title: "逆転裁判 【Switch】" })).toBe(true);
    expect(isSameEdition(a, { ...a, platformId: "ps4" })).toBe(false);
  });
  test("JAN がなければ、版の名前が違うと別の版。通常版と版の名前なしは同じ版", () => {
    const limited = { ...a, editionName: "限定版" };
    expect(isSameEdition(a, limited)).toBe(false);
    expect(isSameEdition({ ...a, editionName: "通常版" }, limited)).toBe(false);
    expect(isSameEdition(a, { ...a, editionName: "通常版" })).toBe(true);
    // 版の名前がなければ、作品名の版の目印を使う
    expect(isSameEdition({ ...a, title: "逆転裁判 限定版" }, limited)).toBe(true);
    expect(isSameEdition({ ...a, jan: "1" }, { ...limited, jan: "1" })).toBe(true);
  });
  test("続編（片方がもう片方を含むだけ）は別の版", () => {
    expect(isSameEdition(a, { ...a, title: "逆転裁判2" })).toBe(false);
  });
});

describe("planImport", () => {
  const plan = (
    c: Collection,
    rows: ImportRow[],
    lookups: Record<number, LookupResult> = {},
    decisions: Record<number, RowDecision> = {},
  ) => planImport(c, rows, lookups, decisions);

  test("重なりがなければ新しい作品", () => {
    expect(plan(empty, [row(2)])[0]).toMatchObject({
      rowNumber: 2,
      action: { kind: "register", target: { kind: "new" } },
      duplicate: null,
      similarWorks: [],
    });
  });

  test("同じ JAN の版があれば duplicate が付き、初期値は skip", () => {
    const c = withJan(
      collection([work("w1", "ほしふるおか", [{ pf: "sw", copies: 2 }])]),
      "w1-e0",
      "4902370548495",
    );
    expect(plan(c, [row(2)], { 2: found() })[0]).toMatchObject({
      action: { kind: "skip", reason: "すでに持っています" },
      duplicate: { editionId: "w1-e0", workTitle: "ほしふるおか", copies: 2 },
    });
  });

  test("duplicate を add にすると、その版への登録になる", () => {
    const c = withJan(
      collection([work("w1", "星降る丘", [{ pf: "sw", copies: 1 }])]),
      "w1-e0",
      "4902370548495",
    );
    const decisions = { 2: { candidate: 0, duplicate: "add", workId: null } satisfies RowDecision };
    expect(plan(c, [row(2)], { 2: found() }, decisions)[0].action).toEqual({
      kind: "register",
      target: { kind: "edition", editionId: "w1-e0", workTitle: "星降る丘" },
    });
  });

  test("JAN がなくても、同じ機種でタイトルが同じ版は重なり。別の機種なら重ならない", () => {
    const c = collection([work("w1", "星降る丘", [{ pf: "sw", copies: 1 }])]);
    expect(plan(c, [row(2)])[0].duplicate?.editionId).toBe("w1-e0");
    expect(plan(c, [row(2, { platformId: "ps4" })])[0].duplicate).toBeNull();
  });

  test("JAN が両方あって違えば、タイトルが同じでも重ならない", () => {
    const c = withJan(
      collection([work("w1", "星降る丘", [{ pf: "sw", copies: 1 }])]),
      "w1-e0",
      "11111111",
    );
    expect(plan(c, [row(2)], { 2: found() })[0].duplicate).toBeNull();
  });

  test("購入予定にだけある版（1本もない）は重なりにせず、その版に登録する", () => {
    const c = {
      ...collection([work("w1", "星降る丘", [{ pf: "sw", copies: 0 }])]),
      wishlistEditionIds: ["w1-e0"],
    };
    expect(plan(c, [row(2)])[0]).toMatchObject({
      duplicate: null,
      action: { kind: "register", target: { kind: "edition", editionId: "w1-e0" } },
    });
  });

  describe("購入予定から外す（wishlistItemId）", () => {
    // 星降る丘（Switch）は購入予定にだけある版。月（Switch、JAN 11111111）は1本持っている
    const wished: Collection = {
      ...withJan(
        collection([
          work("w1", "星降る丘", [{ pf: "sw", copies: 0 }]),
          work("w2", "月", [{ pf: "sw", copies: 1 }]),
        ]),
        "w2-e0",
        "11111111",
      ),
      wishlistEditionIds: ["w1-e0"],
      wishlist: [{ id: "i1", editionId: "w1-e0", memo: "", createdAt: "2026-12-01T00:00:00Z" }],
    };
    const csv = (over: Partial<RowDecision> = {}): RowDecision => ({
      candidate: "csv",
      duplicate: "skip",
      workId: null,
      ...over,
    });

    test("購入予定にだけある版に登録する行は、その購入予定を外す", () => {
      expect(plan(wished, [row(2)])[0].action).toEqual({
        kind: "register",
        target: {
          kind: "edition",
          editionId: "w1-e0",
          workTitle: "星降る丘",
          wishlistItemId: "i1",
        },
      });
    });

    test("同じ購入予定の版になる後の行は外さない（外すのは最初の行だけ）", () => {
      const result = plan(wished, [row(2), row(3)]);
      expect(result.map((r) => r.action)).toEqual([
        {
          kind: "register",
          target: {
            kind: "edition",
            editionId: "w1-e0",
            workTitle: "星降る丘",
            wishlistItemId: "i1",
          },
        },
        {
          kind: "register",
          target: { kind: "edition", editionId: "w1-e0", workTitle: "星降る丘" },
        },
      ]);
    });

    test("候補を変えて別の登録先・重なりになったら外さない", () => {
      const other = found(candidate({ title: "雲の上", jan: "22222222" }));
      const owned = found(candidate({ title: "月", jan: "11111111" }));
      const lookups = { 2: other, 3: owned };
      const rows = [row(2), row(3)];
      // CSV の内容（星降る丘）なら購入予定の版
      const toWish = plan(wished, rows, lookups, { 2: csv(), 3: csv() });
      expect(toWish[0].action).toMatchObject({ target: { wishlistItemId: "i1" } });
      // 候補を選ぶと、2行目は新しい作品、3行目は持っている月との重なり
      const changed = plan(wished, rows, lookups, {
        2: csv({ candidate: 0 }),
        3: csv({ candidate: 0, duplicate: "add" }),
      });
      expect(changed.map((r) => r.action)).toEqual([
        { kind: "register", target: { kind: "new" } },
        {
          kind: "register",
          target: { kind: "edition", editionId: "w2-e0", workTitle: "月" },
        },
      ]);
      expect(changed[1].duplicate?.editionId).toBe("w2-e0");
    });

    test("購入予定にない版（1本以上持っている版）への登録は外さない", () => {
      const result = plan(
        wished,
        [row(2, { title: "月", jan: "11111111" })],
        {},
        {
          2: csv({ duplicate: "add" }),
        },
      );
      expect(result[0].action).toEqual({
        kind: "register",
        target: { kind: "edition", editionId: "w2-e0", workTitle: "月" },
      });
    });
  });

  test("似たタイトルの作品は similarWorks に出し、初期値は new、workId を選ぶと work", () => {
    const c = collection([work("w1", "星降る丘 外伝", [{ pf: "ps4", copies: 1 }])]);
    expect(plan(c, [row(2)])[0]).toMatchObject({
      similarWorks: [{ workId: "w1", title: "星降る丘 外伝" }],
      action: { kind: "register", target: { kind: "new" } },
    });
    const decisions = {
      2: { candidate: "csv", duplicate: "skip", workId: "w1" } satisfies RowDecision,
    };
    expect(plan(c, [row(2)], {}, decisions)[0].action).toEqual({
      kind: "register",
      target: { kind: "work", workId: "w1", title: "星降る丘 外伝" },
    });
  });

  test("ファイルの中で同じ版になる後の行は、最初の行への row になる", () => {
    const result = plan(empty, [row(2), row(3, { title: "月" }), row(4)]);
    expect(result.map((r) => r.action)).toEqual([
      { kind: "register", target: { kind: "new" } },
      { kind: "register", target: { kind: "new" } },
      { kind: "register", target: { kind: "row", rowNumber: 2 } },
    ]);
  });

  test("JAN のない行が作る版に JAN のある後の行が足されると、その版は後の行の JAN で作り、JAN の違う行は同じ作品の別の版になる", () => {
    const result = plan(empty, [
      row(2),
      row(3, { jan: "11111111" }),
      row(4, { jan: "22222222" }),
      row(5),
    ]);
    expect(result.map((r) => r.action)).toEqual([
      { kind: "register", target: { kind: "new" } },
      { kind: "register", target: { kind: "row", rowNumber: 2 } },
      { kind: "register", target: { kind: "rowWork", rowNumber: 2 } },
      { kind: "register", target: { kind: "row", rowNumber: 2 } },
    ]);
    expect(result.map((r) => r.resolved?.jan)).toEqual(["11111111", "11111111", "22222222", null]);
  });

  describe("同じ作品の通常版と限定版（イシュー #77）", () => {
    const csv = (over: Partial<RowDecision> = {}): RowDecision => ({
      candidate: "csv",
      duplicate: "skip",
      workId: null,
      ...over,
    });
    const targets = (rows: ReturnType<typeof plan>) =>
      rows.map((r) => (r.action.kind === "register" ? r.action.target : r.action.kind));

    test("JAN がないファイルの中：後の行は、前の行の作品の別の版", () => {
      const result = plan(empty, [
        row(2),
        row(3, { title: "星降る丘 限定版" }),
        row(4, { title: "【限定版】星降る丘" }),
        row(5, { title: "星降る丘 豪華版" }),
      ]);
      expect(targets(result)).toEqual([
        { kind: "new" },
        { kind: "rowWork", rowNumber: 2 },
        { kind: "row", rowNumber: 3 },
        { kind: "rowWork", rowNumber: 2 },
      ]);
      expect(result.map((r) => r.sameWorkRow)).toEqual([null, 2, null, 2]);
      expect(result.map((r) => [r.resolved?.title, r.resolved?.editionName])).toEqual([
        ["星降る丘", null],
        ["星降る丘", "限定版"],
        ["星降る丘", "限定版"],
        ["星降る丘", "豪華版"],
      ]);
    });

    test("JAN があるファイルの中：候補の JAN が違っても、前の行の作品の別の版", () => {
      const lookups = {
        2: found(candidate({ title: "星降る丘 通常版" })),
        3: found(candidate({ title: "【限定版】星降る丘 -Switch", jan: "4902370548501" })),
      };
      expect(targets(plan(empty, [row(2), row(3)], lookups))).toEqual([
        { kind: "new" },
        { kind: "rowWork", rowNumber: 2 },
      ]);
    });

    test("前に言葉が付いた限定版も、前の行の作品の別の版", () => {
      const lookups = {
        2: found(candidate({ title: "星降る丘 -Switch" })),
        3: found(candidate({ title: "星降る丘 期間限定版 -Switch", jan: "4902370548501" })),
      };
      const result = plan(empty, [row(2), row(3)], lookups);
      expect(targets(result)).toEqual([{ kind: "new" }, { kind: "rowWork", rowNumber: 2 }]);
      expect(result[1].resolved?.editionName).toBe("期間限定版");
    });

    test("登録済みの通常版があれば、その作品の別の版", () => {
      const c = collection([work("w1", "星降る丘", [{ pf: "sw", copies: 1 }])]);
      const limited = [row(2, { title: "星降る丘 限定版" })];
      expect(targets(plan(c, limited))).toEqual([
        { kind: "work", workId: "w1", title: "星降る丘" },
      ]);
      expect(
        targets(plan(withJan(c, "w1-e0", "11111111"), [{ ...limited[0], jan: "22222222" }])),
      ).toEqual([{ kind: "work", workId: "w1", title: "星降る丘" }]);
    });

    test("登録済みの限定版と同じ版の名前なら重なり", () => {
      const base = work("w1", "星降る丘", [{ pf: "sw", copies: 1 }]);
      const c = collection([
        { ...base, editions: base.editions.map((e) => ({ ...e, editionName: "限定版" })) },
      ]);
      const result = plan(c, [row(2, { title: "星降る丘 限定版" }), row(3)]);
      expect(result[0].duplicate?.editionId).toBe("w1-e0");
      expect(result[1].duplicate).toBeNull();
    });

    test("似た作品が3件を超えても、同じ作品を候補の先頭に出す", () => {
      const c = collection(
        ["星降る丘（赤）", "星降る丘（緑）", "星降る丘（青）", "星降る丘"].map((title, i) =>
          work(`w${i}`, title, [{ pf: "sw", copies: 1 }]),
        ),
      );
      const [result] = plan(c, [row(2, { title: "星降る丘 限定版" })]);
      expect(result.similarWorks[0]).toEqual({ workId: "w3", title: "星降る丘" });
      expect(targets([result])).toEqual([{ kind: "work", workId: "w3", title: "星降る丘" }]);
    });

    test("新しい作品を選ぶと new", () => {
      const c = collection([work("w1", "月", [{ pf: "sw", copies: 1 }])]);
      const rows = [row(2), row(3, { title: "星降る丘 限定版" }), row(4, { title: "月 限定版" })];
      const decisions = { 3: csv({ workId: NEW_WORK }), 4: csv({ workId: NEW_WORK }) };
      expect(targets(plan(c, rows, {}, decisions))).toEqual([
        { kind: "new" },
        { kind: "new" },
        { kind: "new" },
      ]);
    });

    test("前に選んだ作品が候補からなくなったら、自動の登録先に戻る", () => {
      const c = collection([work("w1", "星降る丘", [{ pf: "sw", copies: 1 }])]);
      const rows = [row(2, { title: "星降る丘 限定版" })];
      expect(targets(plan(c, rows, {}, { 2: csv({ workId: "w9" }) }))).toEqual([
        { kind: "work", workId: "w1", title: "星降る丘" },
      ]);
    });

    test("括弧の中が違う作品はまとめない", () => {
      const result = plan(empty, [
        row(2, { title: "星降る丘（赤）", jan: "11111111" }),
        row(3, { title: "星降る丘（緑）", jan: "22222222" }),
        row(4, { title: "星降る丘（赤） 限定版", platformId: "ps4" }),
      ]);
      expect(targets(result)).toEqual([
        { kind: "new" },
        { kind: "new" },
        { kind: "rowWork", rowNumber: 2 },
      ]);
    });

    // イシュー #101
    describe("機種が違う版", () => {
      const ps4 = (rowNumber: number, over: Partial<ImportRow> = {}) =>
        row(rowNumber, { platformId: "ps4", ...over });
      const steam = (rowNumber: number, over: Partial<ImportRow> = {}) =>
        row(rowNumber, { platformId: "steam", ...over });
      const owned = work("w1", "星降る丘", [{ pf: "ps4", copies: 1 }]);

      test("同じファイルの中：後の行は、最初の行の作品の別の版", () => {
        const result = plan(empty, [row(2), ps4(3), steam(4)]);
        expect(targets(result)).toEqual([
          { kind: "new" },
          { kind: "rowWork", rowNumber: 2 },
          { kind: "rowWork", rowNumber: 2 },
        ]);
        expect(result.map((r) => r.sameWorkRow)).toEqual([null, 2, 2]);
        // 相手の作品の機種は、前の行のものをすべて出す
        expect(result.map((r) => r.crossPlatform)).toEqual([
          [],
          [{ title: "星降る丘", platformIds: ["sw"] }],
          [{ title: "星降る丘", platformIds: ["sw", "ps4"] }],
        ]);
      });

      test("同じファイルの中：候補の JAN が違ってもまとめる", () => {
        const lookups = {
          2: found(),
          3: found(candidate({ title: "星降る丘 【PS4】", jan: "4902370548501" })),
        };
        expect(targets(plan(empty, [row(2), ps4(3)], lookups))).toEqual([
          { kind: "new" },
          { kind: "rowWork", rowNumber: 2 },
        ]);
      });

      test("登録済みの作品があれば、その作品の別の版", () => {
        const [result] = plan(collection([owned]), [row(2)]);
        expect(targets([result])).toEqual([{ kind: "work", workId: "w1", title: "星降る丘" }]);
        expect(result.similarWorks).toEqual([{ workId: "w1", title: "星降る丘" }]);
        expect(result.crossPlatform).toEqual([{ title: "星降る丘", platformIds: ["ps4"] }]);
      });

      test("登録済みの1つの作品に2つの機種の版があっても、1つの作品と数える", () => {
        const both = work("w1", "星降る丘", [
          { pf: "ps4", copies: 2 },
          { pf: "steam", copies: 1 },
        ]);
        const [result] = plan(collection([both]), [row(2)]);
        expect(targets([result])).toEqual([{ kind: "work", workId: "w1", title: "星降る丘" }]);
        expect(result.crossPlatform).toEqual([
          { title: "星降る丘", platformIds: ["ps4", "steam"] },
        ]);
      });

      test("作品名が同じで別の作品：「新しい作品」に変えられ、後の同じ機種の限定版はその作品に付く", () => {
        const result = plan(
          empty,
          [row(2), ps4(3), ps4(4, { title: "星降る丘 限定版" })],
          {},
          { 3: csv({ workId: NEW_WORK }) },
        );
        expect(targets(result)).toEqual([
          { kind: "new" },
          { kind: "new" },
          { kind: "rowWork", rowNumber: 3 },
        ]);
        expect(result[1].crossPlatform).toEqual([{ title: "星降る丘", platformIds: ["sw"] }]);
        expect(result[2].crossPlatform).toEqual([]);
      });

      test("作品名が同じで別の作品：登録済みの作品があるときも「新しい作品」に変えられる", () => {
        const [result] = plan(collection([owned]), [row(2)], {}, { 2: csv({ workId: NEW_WORK }) });
        expect(targets([result])).toEqual([{ kind: "new" }]);
        expect(result.crossPlatform).toHaveLength(1);
      });

      test("同じ名前の作品を分けて登録してあれば、初期値は「新しい作品」で、どれも選べる", () => {
        const c = collection([owned, work("w2", "星降る丘", [{ pf: "steam", copies: 1 }])]);
        const result = plan(c, [row(2)]);
        expect(targets(result)).toEqual([{ kind: "new" }]);
        expect(result[0].similarWorks.map((w) => w.workId)).toEqual(["w1", "w2"]);
        expect(result[0].crossPlatform).toEqual([
          { title: "星降る丘", platformIds: ["ps4"] },
          { title: "星降る丘", platformIds: ["steam"] },
        ]);
        expect(targets(plan(c, [row(2)], {}, { 2: csv({ workId: "w2" }) }))).toEqual([
          { kind: "work", workId: "w2", title: "星降る丘" },
        ]);
      });

      test("分けて登録した同じ名前の作品があれば、前の別の機種の行にもまとめない", () => {
        const sw = work("w2", "星降る丘", [{ pf: "sw", copies: 1 }]);
        const ds = row(3, { platformId: "ds" });
        const result = plan(collection([owned, sw]), [steam(2), ds]);
        expect(targets(result)).toEqual([{ kind: "new" }, { kind: "new" }]);
        expect(result[1].sameWorkRow).toBeNull();
        // 前の行の作品も、相手と選択肢に出す（イシュー #106）
        expect(result[1].rowWorks.map((w) => w.rowNumber)).toEqual([2]);
        expect(result[1].crossPlatform.map((w) => w.platformIds)).toEqual([
          ["ps4"],
          ["sw"],
          ["steam"],
        ]);
      });

      test("登録済みの同じ機種の作品があれば、別の機種の作品より先に使う", () => {
        const c = collection([owned, work("w2", "星降る丘", [{ pf: "sw", copies: 1 }])]);
        const [result] = plan(c, [row(2, { title: "星降る丘 限定版" })]);
        expect(targets([result])).toEqual([{ kind: "work", workId: "w2", title: "星降る丘" }]);
        expect(result.similarWorks.map((w) => w.workId)).toEqual(["w2", "w1"]);
        expect(result.crossPlatform).toEqual([]);
      });

      test("登録済みの同じ機種の作品があれば、前の行の作品は選択肢に出さない", () => {
        const c = collection([work("w2", "星降る丘", [{ pf: "sw", copies: 1 }])]);
        const result = plan(c, [
          row(2, { title: "星降る丘 限定版" }),
          row(3, { title: "星降る丘 豪華版" }),
        ]);
        const registered = { kind: "work", workId: "w2", title: "星降る丘" };
        expect(targets(result)).toEqual([registered, registered]);
        expect(result.map((r) => r.sameWorkRow)).toEqual([null, null]);
      });

      test("同じ機種と別の機種の版がある作品も、候補には1回だけ出す", () => {
        const both = work("w1", "星降る丘", [
          { pf: "ps4", copies: 1 },
          { pf: "sw", copies: 1 },
        ]);
        const [result] = plan(collection([both]), [row(2, { title: "星降る丘 限定版" })]);
        expect(result.similarWorks).toEqual([{ workId: "w1", title: "星降る丘" }]);
      });

      test("ファイルの中の同じ機種の行を、登録済みの別の機種の作品より先に使う", () => {
        const rows = [row(2), row(3, { title: "星降る丘 限定版" })];
        // 2行目は登録済みの作品に入るので、3行目もその作品として指す（イシュー #106）
        const registered = { kind: "work", workId: "w1", title: "星降る丘" };
        expect(targets(plan(collection([owned]), rows))).toEqual([registered, registered]);
        expect(
          targets(plan(collection([owned]), rows, {}, { 2: csv({ workId: NEW_WORK }) })),
        ).toEqual([{ kind: "new" }, { kind: "rowWork", rowNumber: 2 }]);
      });

      test("最初の行を飛ばすと、後の行が作品を作る", () => {
        const result = plan(
          empty,
          [row(2), ps4(3), steam(4)],
          {},
          { 2: csv({ candidate: "skip" }) },
        );
        expect(targets(result)).toEqual([
          "skip",
          { kind: "new" },
          { kind: "rowWork", rowNumber: 3 },
        ]);
      });

      // イシュー #107
      test("CSV の内容で登録する行：作品名から機種の語を除いて、別の機種の版とまとめる", () => {
        const result = plan(empty, [
          row(2, { platformId: "3ds", title: "大乱闘スマッシュブラザーズ for Nintendo 3DS" }),
          row(3, { platformId: "wiiu", title: "大乱闘スマッシュブラザーズ for Wii U" }),
        ]);
        expect(result.map((r) => r.resolved?.title)).toEqual([
          "大乱闘スマッシュブラザーズ",
          "大乱闘スマッシュブラザーズ",
        ]);
        expect(targets(result)).toEqual([{ kind: "new" }, { kind: "rowWork", rowNumber: 2 }]);
        expect(result[1].crossPlatform).toEqual([
          { title: "大乱闘スマッシュブラザーズ", platformIds: ["3ds"] },
        ]);
      });

      // イシュー #106
      describe("同じ名前の作品が2つ以上", () => {
        const a = (rowNumber: number, platformId: string, over: Partial<ImportRow> = {}) =>
          row(rowNumber, { title: "A作品", platformId, ...over });
        const wiiDs3ds = [a(2, "wii"), a(3, "ds"), a(4, "3ds")];
        const split = { 3: csv({ workId: NEW_WORK }) };

        test("分けなければ、どの行も最初の行の作品にまとめ、相手の機種をすべて出す", () => {
          const result = plan(empty, wiiDs3ds);
          expect(targets(result)).toEqual([
            { kind: "new" },
            { kind: "rowWork", rowNumber: 2 },
            { kind: "rowWork", rowNumber: 2 },
          ]);
          expect(result[2].rowWorks).toEqual([
            { rowNumber: 2, title: "A作品", platformIds: ["wii", "ds"] },
          ]);
          expect(result[2].crossPlatform).toEqual([{ title: "A作品", platformIds: ["wii", "ds"] }]);
        });

        test("Wii・DS・3DS のうち Wii だけ別の作品：DS を分けると、3DS の初期値は「新しい作品」で、どちらの作品も選べる", () => {
          const result = plan(empty, wiiDs3ds, {}, split);
          expect(targets(result)).toEqual([{ kind: "new" }, { kind: "new" }, { kind: "new" }]);
          expect(result[2].sameWorkRow).toBeNull();
          expect(result[2].rowWorks).toEqual([
            { rowNumber: 2, title: "A作品", platformIds: ["wii"] },
            { rowNumber: 3, title: "A作品", platformIds: ["ds"] },
          ]);
          expect(result[2].crossPlatform).toEqual([
            { title: "A作品", platformIds: ["wii"] },
            { title: "A作品", platformIds: ["ds"] },
          ]);
          const chosen = plan(
            empty,
            wiiDs3ds,
            {},
            { ...split, 4: csv({ workId: rowWorkChoice(3) }) },
          );
          expect(targets(chosen)[2]).toEqual({ kind: "rowWork", rowNumber: 3 });
          // 選んでも、相手は残す
          expect(chosen[2].crossPlatform).toHaveLength(2);
        });

        test("登録済みの作品から前の行を分けたときも、初期値は「新しい作品」で、どちらの作品も選べる", () => {
          const wii = work("w1", "A作品", [{ pf: "wii", copies: 1 }]);
          const rows = [a(2, "ds"), a(3, "3ds")];
          const result = plan(collection([wii]), rows, {}, { 2: csv({ workId: NEW_WORK }) });
          expect(targets(result)).toEqual([{ kind: "new" }, { kind: "new" }]);
          expect(result[1].similarWorks).toEqual([{ workId: "w1", title: "A作品" }]);
          expect(result[1].rowWorks).toEqual([
            { rowNumber: 2, title: "A作品", platformIds: ["ds"] },
          ]);
          expect(result[1].crossPlatform).toEqual([
            { title: "A作品", platformIds: ["wii"] },
            { title: "A作品", platformIds: ["ds"] },
          ]);
          const decisions = { 2: csv({ workId: NEW_WORK }), 3: csv({ workId: rowWorkChoice(2) }) };
          expect(targets(plan(collection([wii]), rows, {}, decisions))[1]).toEqual({
            kind: "rowWork",
            rowNumber: 2,
          });
        });

        test("登録済みの作品にまとめた前の行は、同じ作品と数える", () => {
          const wii = work("w1", "A作品", [{ pf: "wii", copies: 1 }]);
          const result = plan(collection([wii]), [a(2, "ds"), a(3, "3ds")]);
          const registered = { kind: "work", workId: "w1", title: "A作品" };
          expect(targets(result)).toEqual([registered, registered]);
          expect(result[1].crossPlatform).toEqual([{ title: "A作品", platformIds: ["wii"] }]);
          // 登録済みの作品として選べるので、前の行の作品としては出さない
          expect(result[1].rowWorks).toEqual([]);
        });

        test("同じ機種の前の行があれば今までどおりその作品にし、ほかの前の行の作品も選べる", () => {
          const rows = [...wiiDs3ds.slice(0, 2), a(4, "ds", { title: "A作品 限定版" })];
          const result = plan(empty, rows, {}, split);
          expect(targets(result)[2]).toEqual({ kind: "rowWork", rowNumber: 3 });
          expect(result[2].rowWorks.map((w) => w.rowNumber)).toEqual([2, 3]);
          expect(result[2].crossPlatform).toEqual([]);
          const chosen = plan(empty, rows, {}, { ...split, 4: csv({ workId: rowWorkChoice(2) }) });
          expect(targets(chosen)[2]).toEqual({ kind: "rowWork", rowNumber: 2 });
        });

        test("同じ機種の前の行が登録済みの作品に入るときは、その作品を初期値にし、前の行の作品としては出さない", () => {
          const steam = work("w1", "A作品", [{ pf: "steam", copies: 1 }]);
          const rows = [a(2, "ps4"), a(3, "sw"), a(4, "sw", { title: "A作品 限定版" })];
          const result = plan(collection([steam]), rows);
          const registered = { kind: "work", workId: "w1", title: "A作品" };
          expect(targets(result)).toEqual([registered, registered, registered]);
          expect(result[2].rowWorks).toEqual([]);
          expect(result[2].similarWorks).toEqual([{ workId: "w1", title: "A作品" }]);
        });

        test("選んだ前の行の作品が選択肢からなくなったら、自動の登録先に戻る", () => {
          const decisions = { 4: csv({ workId: rowWorkChoice(3) }) };
          // 3行目を分けていないので、3行目の作品はない
          expect(targets(plan(empty, wiiDs3ds, {}, decisions))[2]).toEqual({
            kind: "rowWork",
            rowNumber: 2,
          });
        });
      });

      test("作品名が違えばまとめない", () => {
        const result = plan(empty, [
          row(2),
          ps4(3, { title: "星降る丘2" }),
          steam(4, { title: "星降る丘（赤）" }),
        ]);
        expect(targets(result)).toEqual([{ kind: "new" }, { kind: "new" }, { kind: "new" }]);
        expect(result.every((r) => r.crossPlatform.length === 0)).toBe(true);
      });
    });
  });

  test("最初の行を飛ばしたら、後の行がその版を作る", () => {
    const decisions = {
      2: { candidate: "skip", duplicate: "skip", workId: null } satisfies RowDecision,
    };
    const result = plan(empty, [row(2), row(3)], {}, decisions);
    expect(result.map((r) => r.action)).toEqual([
      { kind: "skip", reason: "飛ばす" },
      { kind: "register", target: { kind: "new" } },
    ]);
  });

  test("multiple で未選択なら unresolved", () => {
    const multiple: LookupResult = { status: "multiple", candidates: [candidate(), candidate()] };
    expect(plan(empty, [row(2)], { 2: multiple })[0]).toMatchObject({
      resolved: null,
      action: { kind: "unresolved" },
    });
  });

  test("同じ CSV の2回目：前回の登録が所持品にあれば全行が skip", () => {
    // 1回目：星降る丘（候補あり、JAN つき）と 月（見つからない）を登録した後の所持品
    const c = withJan(
      collection([
        work("w1", "星降る丘", [{ pf: "sw", copies: 2 }]),
        work("w2", "月", [{ pf: "sw", copies: 1 }]),
      ]),
      "w1-e0",
      "4902370548495",
    );
    const rows = [row(2, { count: 2 }), row(3, { title: "月" })];
    const lookups = { 2: found(), 3: { status: "not_found" } as const };
    expect(plan(c, rows, lookups).map((r) => r.action.kind)).toEqual(["skip", "skip"]);
  });
});

test("planImport：所持品が多くても、作品の比べる形と似た作品は、所持品ごとに1回だけ求める", () => {
  const works = Array.from({ length: 200 }, (_, i) =>
    work(`w${i}`, `持っている作品 ${i}`, [{ pf: "sw", copies: 1 }]),
  );
  const many = collection(works);
  const rows = Array.from({ length: 50 }, (_, i) => row(i + 2, { title: `新しい作品 ${i}` }));
  vi.mocked(matching.titleKey).mockClear();
  vi.mocked(matching.registrationTargets).mockClear();
  // 問い合わせの結果が届くたびに計画を作り直す
  planImport(many, rows, {}, {});
  planImport(many, rows, {}, {});
  expect(vi.mocked(matching.titleKey).mock.calls.length).toBeLessThanOrEqual(200 + 50);
  expect(matching.registrationTargets).toHaveBeenCalledTimes(50);
});
