import { describe, expect, test } from "vitest";
import type { Condition } from "./types";
import { collection, platforms, work } from "./testHelpers";
import { consoleTitle, sortShelfItems, toShelfItems } from "./shelf";

describe("toShelfItems", () => {
  test("同じ作品の別機種の版は1マスにまとまり、本数は全部の合計", () => {
    const [item] = toShelfItems(
      collection([
        work("w1", "星降る丘", [
          { pf: "steam", copies: 2 },
          { pf: "sw", copies: 1 },
        ]),
      ]),
    );
    expect(item.platformIds).toEqual(["sw", "steam"]);
    expect(item.count).toBe(3);
    expect(item.units).toHaveLength(3);
  });

  test("同じ機種の版が複数あっても機種は重複しない", () => {
    const [item] = toShelfItems(
      collection([
        work("w1", "A", [
          { pf: "sw", copies: 1 },
          { pf: "sw", copies: 1 },
        ]),
      ]),
    );
    expect(item.platformIds).toEqual(["sw"]);
  });

  test("1本もない作品（購入予定だけ）は出さない", () => {
    expect(toShelfItems(collection([work("w1", "A", [{ pf: "sw", copies: 0 }])]))).toEqual([]);
  });

  test("ゲーム機は1台以上あるものだけ、形態はパッケージとして扱う", () => {
    const model = (id: string, units: number) => ({
      id,
      platformId: "sw",
      modelNumber: null,
      colorEdition: "ホワイト",
      jan: null,
      units: Array.from({ length: units }, (_, i) => ({
        id: `${id}-u${i}`,
        consoleModelId: id,
        condition: 4 as Condition,
        hasBox: true,
        hasManual: false,
        hasAccessories: true,
        memo: "",
        createdAt: `2026-02-0${i + 1}T00:00:00Z`,
      })),
    });
    const items = toShelfItems(collection([], [model("m1", 2), model("m2", 0)]));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "console",
      id: "m1",
      title: "Nintendo Switch ホワイト",
      platformIds: ["sw"],
      count: 2,
      latestAt: "2026-02-02T00:00:00Z",
    });
    expect(items[0].units[0]).toEqual({
      platformId: "sw",
      format: "package",
      condition: 4,
      hasBox: true,
      hasManual: false,
    });
  });
});

describe("consoleTitle", () => {
  test("色・エディションがなければ機種名だけ", () => {
    const m = {
      id: "m",
      platformId: "sw",
      modelNumber: null,
      colorEdition: null,
      jan: null,
      units: [],
    };
    expect(consoleTitle(m, platforms[1])).toBe("Nintendo Switch");
    expect(consoleTitle({ ...m, colorEdition: "ネオン" }, platforms[1])).toBe(
      "Nintendo Switch ネオン",
    );
  });
});

describe("sortShelfItems", () => {
  const items = () =>
    toShelfItems(
      collection([
        work("a", "ゲーム10", [{ pf: "sw", copies: [{ at: "2026-03-01T00:00:00Z" }] }]),
        work("b", "ゲーム2", [
          { pf: "sw", copies: [{ at: "2026-01-01T00:00:00Z" }, { at: "2026-05-01T00:00:00Z" }] },
        ]),
        work("c", "あ", [{ pf: "sw", copies: [{ at: "2026-04-01T00:00:00Z" }] }]),
      ]),
    );

  test("タイトル順は ja の並び（数字は数として）", () => {
    expect(sortShelfItems(items(), "title").map((i) => i.title)).toEqual([
      "あ",
      "ゲーム2",
      "ゲーム10",
    ]);
  });

  test("登録が新しい順は一番新しい1本の順", () => {
    expect(sortShelfItems(items(), "newest").map((i) => i.id)).toEqual(["b", "c", "a"]);
  });

  test("元の配列は変えない", () => {
    const list = items();
    const before = list.map((i) => i.id);
    sortShelfItems(list, "title");
    expect(list.map((i) => i.id)).toEqual(before);
  });
});
