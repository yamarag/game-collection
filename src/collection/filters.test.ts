import { describe, expect, test } from "vitest";
import { activeFilterCount, emptyFilters, facetCounts, matchesFilters } from "./filters";
import { toShelfItems } from "./shelf";
import { collection, makeConsoleModel, makeConsoleUnit, work } from "./testHelpers";
import type { Condition } from "./types";

const withFilters = (patch: Partial<ReturnType<typeof emptyFilters>>) => ({
  ...emptyFilters(),
  ...patch,
});

// w1: SW 状態5 + PS4 状態2、w2: SW ダウンロードのみ、w3: PS4 状態5、ゲーム機: SW 状態4 箱あり
const items = () =>
  toShelfItems(
    collection(
      [
        work("w1", "星降る丘", [
          { pf: "sw", copies: [{ condition: 5 }] },
          { pf: "ps4", copies: [{ condition: 2 }] },
        ]),
        work("w2", "ドラゴンクエスト", [{ pf: "sw", copies: [{ format: "download" }] }]),
        work("w3", "月夜", [{ pf: "ps4", copies: [{ condition: 5 }] }]),
      ],
      [
        makeConsoleModel({
          id: "m1",
          platformId: "sw",
          colorEdition: "ホワイト",
          units: [makeConsoleUnit({ id: "u1", consoleModelId: "m1", condition: 4, hasBox: true })],
        }),
      ],
    ),
  );
const ids = (f: ReturnType<typeof emptyFilters>) =>
  items()
    .filter((i) => matchesFilters(i, f))
    .map((i) => i.id);

describe("matchesFilters", () => {
  test("条件なしはすべて出る", () => {
    expect(ids(emptyFilters())).toEqual(["w1", "w2", "w3", "m1"]);
  });

  test("同じグループはどれか、グループ同士はすべて（同じ1本が満たす）", () => {
    const c = (...v: Condition[]) => new Set(v);
    expect(ids(withFilters({ platform: new Set(["sw"]), condition: c(2) }))).toEqual([]);
    expect(ids(withFilters({ platform: new Set(["sw"]), condition: c(5, 2) }))).toEqual(["w1"]);
  });

  test("状態を選ぶとダウンロード版だけの作品は出ない", () => {
    expect(ids(withFilters({ condition: new Set<Condition>([1, 2, 3, 4, 5]) }))).toEqual([
      "w1",
      "w3",
      "m1",
    ]);
  });

  test("形態パッケージでゲーム機が出て、ダウンロードでは出ない", () => {
    expect(ids(withFilters({ format: new Set(["package"]) }))).toContain("m1");
    expect(ids(withFilters({ format: new Set(["download"]) }))).toEqual(["w2"]);
  });

  test("種類（ソフト／ゲーム機）", () => {
    expect(ids(withFilters({ kind: new Set(["console"]) }))).toEqual(["m1"]);
    expect(ids(withFilters({ kind: new Set(["soft"]) }))).toEqual(["w1", "w2", "w3"]);
  });

  test("付属は箱・説明書のどれかがあればよく、ゲーム機にも効く", () => {
    expect(ids(withFilters({ extras: new Set(["box"]) }))).toEqual(["w1", "w3", "m1"]);
    expect(ids(withFilters({ extras: new Set(["manual"]) }))).toEqual([]);
    expect(ids(withFilters({ extras: new Set(["box", "manual"]) }))).toEqual(["w1", "w3", "m1"]);
  });

  test("タイトル検索は部分一致で表記ゆれを無視し、空白だけは全部", () => {
    expect(ids(withFilters({ q: "ﾄﾞﾗｺﾞﾝ" }))).toEqual(["w2"]);
    expect(ids(withFilters({ q: "どらごん くえすと" }))).toEqual(["w2"]);
    expect(ids(withFilters({ q: "switch ホワイト" }))).toEqual(["m1"]);
    expect(ids(withFilters({ q: "  " }))).toHaveLength(4);
  });

  test("検索と条件はすべてに当てはまる", () => {
    expect(ids(withFilters({ q: "月", platform: new Set(["sw"]) }))).toEqual([]);
  });
});

describe("facetCounts", () => {
  test("件数は他のグループの条件のまま、その項目だけ選んだときの数", () => {
    const f = withFilters({ platform: new Set(["sw"]) });
    const counts = facetCounts(items(), f);
    // 自分のグループの選択には左右されない
    expect(counts.platform.get("ps4")).toBe(2); // w1, w3
    expect(counts.platform.get("sw")).toBe(3); // w1, w2, m1
    // 他のグループには SW が効く
    expect(counts.condition.get(5)).toBe(1); // w1 の SW 版だけ
    expect(counts.condition.get(2)).toBe(0);
    expect(counts.condition.get(4)).toBe(1);
    expect(counts.format.get("download")).toBe(1);
    expect(counts.format.get("package")).toBe(2);
    expect(counts.kind.get("console")).toBe(1);
    expect(counts.kind.get("soft")).toBe(2);
    expect(counts.extras.get("box")).toBe(2);
    expect(counts.extras.get("manual")).toBe(0);
  });

  test("検索はそのまま効く", () => {
    const counts = facetCounts(items(), withFilters({ q: "月夜" }));
    expect(counts.platform.get("ps4")).toBe(1);
    expect(counts.platform.get("sw")).toBe(0);
  });

  test("項目は platform を除き固定で、0件も含む", () => {
    const counts = facetCounts(items(), emptyFilters());
    expect([...counts.condition.keys()]).toEqual([5, 4, 3, 2, 1]);
    expect([...counts.kind.keys()]).toEqual(["soft", "console"]);
    expect([...counts.format.keys()]).toEqual(["package", "download"]);
    expect([...counts.extras.keys()]).toEqual(["box", "manual"]);
    expect(counts.condition.get(1)).toBe(0);
  });
});

test("activeFilterCount は検索の文字を数えず、選んだ項目の数を返す", () => {
  expect(
    activeFilterCount(
      withFilters({ q: "ドラゴン", platform: new Set(["sw", "ps4"]), extras: new Set(["box"]) }),
    ),
  ).toBe(3);
  expect(activeFilterCount(emptyFilters())).toBe(0);
});
