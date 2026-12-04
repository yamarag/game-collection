import { normalizeSourcePriority, SOURCE_IDS, SOURCE_LABELS } from "./sources";

test.each([
  [
    ["yahoo", "rakuten", "igdb"],
    ["yahoo", "rakuten", "igdb"],
  ],
  [["igdb"], ["igdb", "rakuten", "yahoo"]],
  [
    ["yahoo", "amazon", "yahoo"],
    ["yahoo", "rakuten", "igdb"],
  ],
  [[], ["rakuten", "yahoo", "igdb"]],
  [null, ["rakuten", "yahoo", "igdb"]],
  ["rakuten", ["rakuten", "yahoo", "igdb"]],
])("normalizeSourcePriority(%j)", (input, expected) =>
  expect(normalizeSourcePriority(input)).toEqual(expected),
);

test("初期の順は楽天→Yahoo!→IGDB", () => {
  expect(SOURCE_IDS).toEqual(["rakuten", "yahoo", "igdb"]);
});

test("取得元の画面の名前", () => {
  expect(SOURCE_IDS.map((id) => SOURCE_LABELS[id].name)).toEqual([
    "楽天ブックス",
    "Yahoo!ショッピング",
    "IGDB",
  ]);
});
