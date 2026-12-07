import { compareTitles } from "@/collection/shelf";
import { collection, work } from "@/collection/testHelpers";
import type { Collection, ConsoleModel, Work } from "@/collection/types";
import { parseSearchInput, searchCollection } from "./search";

// 作品「ゼルダの伝説」：Switch 版（JAN あり、2本）と PS4 版（購入予定だけ、JAN あり）
function sample(): Collection {
  const zelda: Work = work("w1", "ゼルダの伝説", [
    { pf: "sw", copies: 2 },
    { pf: "ps4", copies: 0 },
  ]);
  zelda.editions[0].jan = "4902370548495";
  zelda.editions[1].jan = "4902370551235";
  const moon: Work = work("w2", "月の庭", [{ pf: "steam", copies: 0 }]);
  moon.editions[0].jan = "4901234567894";
  const star = work("w3", "星の海", [{ pf: "sw", copies: 1 }]);
  const console: ConsoleModel = {
    id: "m1",
    platformId: "sw",
    modelNumber: null,
    colorEdition: "ネオン",
    jan: "4902370542912",
    units: [
      {
        id: "u1",
        consoleModelId: "m1",
        condition: 4,
        hasBox: true,
        hasManual: true,
        hasAccessories: true,
        memo: "",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  };
  const c = collection([zelda, moon, star], [console]);
  c.wishlist = [
    { id: "i1", editionId: "w1-e1", memo: "", createdAt: "2026-02-01T00:00:00Z" },
    { id: "i2", editionId: "w2-e0", memo: "", createdAt: "2026-02-02T00:00:00Z" },
  ];
  c.wishlistEditionIds = ["w1-e1", "w2-e0"];
  return c;
}

test.each([
  ["４９０２３７０５４８４９５", { kind: "jan", jan: "4902370548495" }],
  [" ゼルダ ", { kind: "title", text: "ゼルダ" }],
  ["   ", null],
  ["", null],
])("parseSearchInput(%j)", (text, query) => expect(parseSearchInput(text)).toEqual(query));

test("タイトルはかな・全角半角を無視して部分一致し、本数と機種を出す", () => {
  const hits = searchCollection(sample(), { kind: "title", text: "ｾﾞﾙﾀﾞ" });
  expect(hits).toEqual([
    expect.objectContaining({
      kind: "work",
      id: "w1",
      status: "owned",
      platformIds: ["sw"],
      count: 2,
      wished: [{ itemId: "i1", editionId: "w1-e1", platformId: "ps4" }],
    }),
  ]);
  expect(searchCollection(sample(), { kind: "title", text: "ぜるだ" })).toHaveLength(1);
});

test("購入予定にだけある作品は wished", () => {
  const [hit] = searchCollection(sample(), { kind: "title", text: "月" });
  expect(hit).toMatchObject({ id: "w2", status: "wished", count: 0, platformIds: [] });
});

test("JAN は持っている版なら owned と、その版の本数だけを出す", () => {
  const [hit] = searchCollection(sample(), { kind: "jan", jan: "4902370548495" });
  expect(hit).toMatchObject({
    id: "w1",
    status: "owned",
    count: 2,
    platformIds: ["sw"],
    wished: [],
  });
});

test("JAN が購入予定にだけある版なら wished", () => {
  const [hit] = searchCollection(sample(), { kind: "jan", jan: "4902370551235" });
  expect(hit).toMatchObject({
    id: "w1",
    status: "wished",
    count: 0,
    wished: [{ itemId: "i1", editionId: "w1-e1", platformId: "ps4" }],
  });
});

test("JAN が見つからなければ空", () => {
  expect(searchCollection(sample(), { kind: "jan", jan: "4900000000000" })).toEqual([]);
});

test("ゲーム機をタイトル（機種名＋色）と JAN で探せる", () => {
  const byTitle = searchCollection(sample(), { kind: "title", text: "switch ねおん" });
  expect(byTitle).toEqual([
    expect.objectContaining({
      kind: "console",
      id: "m1",
      title: "Nintendo Switch ネオン",
      count: 1,
    }),
  ]);
  const byJan = searchCollection(sample(), { kind: "jan", jan: "4902370542912" });
  expect(byJan).toEqual([expect.objectContaining({ kind: "console", id: "m1", status: "owned" })]);
});

test("1本もなく購入予定でもない版の JAN は出さない", () => {
  const c = sample();
  c.wishlist = [];
  c.wishlistEditionIds = [];
  expect(searchCollection(c, { kind: "jan", jan: "4902370551235" })).toEqual([]);
  expect(searchCollection(c, { kind: "title", text: "月の庭" })).toEqual([]);
});

test("結果はタイトル順", () => {
  const hits = searchCollection(sample(), { kind: "title", text: "の" });
  const titles = hits.map((h) => h.title);
  expect(titles).toHaveLength(3);
  expect(titles).toEqual([...titles].sort(compareTitles));
});
