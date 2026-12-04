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

test("imageKey は作品の代表画像、なければ画像がある最初の版の画像", () => {
  const withCover = {
    ...work("w1", "代表あり", [{ pf: "sw", copies: 1 }]),
    coverImageKey: "cover",
  };
  const base = work("w2", "版だけ", [
    { pf: "sw", copies: 1 },
    { pf: "ps4", copies: 1 },
  ]);
  const editionOnly = {
    ...base,
    editions: base.editions.map((e, i) => ({ ...e, imageKey: i === 1 ? "ed-img" : null })),
  };
  const none = work("w3", "なし", [{ pf: "sw", copies: 1 }]);
  const items = toShelfItems(collection([withCover, editionOnly, none]));
  expect(Object.fromEntries(items.map((i) => [i.id, i.imageKey]))).toEqual({
    w1: "cover",
    w2: "ed-img",
    w3: null,
  });
});

test("ゲーム機の imageKey は機種の情報の画像", () => {
  const model = {
    id: "m1",
    platformId: "sw",
    modelNumber: null,
    colorEdition: null,
    jan: null,
    imageKey: "model-img",
    units: [
      {
        id: "u1",
        consoleModelId: "m1",
        condition: 3 as const,
        hasBox: true,
        hasManual: true,
        hasAccessories: true,
        memo: "",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  };
  const [item] = toShelfItems(collection([], [model]));
  expect(item.imageKey).toBe("model-img");
});
