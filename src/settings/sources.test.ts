import {
  DEFAULT_SOURCE_PRIORITY,
  normalizeSourcePriority,
  orDefaultSourcePriority,
  SOURCE_LABELS,
} from "./sources";

// 取得元の優先順の決まりは、ここで固める（設定画面・登録画面・取り込みの3つが同じ処理を使う）
test.each([
  // 保存した順をそのまま使う
  [
    ["yahoo", "rakuten", "igdb"],
    ["yahoo", "rakuten", "igdb"],
  ],
  // 足りない取得元は、初期の順で後ろに足す（設定画面に出る順と、探す順をそろえる）
  [["igdb"], ["igdb", "rakuten", "yahoo"]],
  [
    ["yahoo", "igdb"],
    ["yahoo", "igdb", "rakuten"],
  ],
  // 知らない名前は除き、重複は最初の出現だけを残す
  [
    ["yahoo", "amazon", "yahoo"],
    ["yahoo", "rakuten", "igdb"],
  ],
  [
    ["igdb", "igdb", "yahoo"],
    ["igdb", "yahoo", "rakuten"],
  ],
  [
    [1, null, "yahoo"],
    ["yahoo", "rakuten", "igdb"],
  ],
  // 知らない名前しかない・空・行がない・配列でない ときは初期の順
  [["amazon"], ["rakuten", "yahoo", "igdb"]],
  [[], ["rakuten", "yahoo", "igdb"]],
  [null, ["rakuten", "yahoo", "igdb"]],
  [undefined, ["rakuten", "yahoo", "igdb"]],
  ["rakuten", ["rakuten", "yahoo", "igdb"]],
])("normalizeSourcePriority(%j)", (input, expected) =>
  expect(normalizeSourcePriority(input)).toEqual(expected),
);

test("初期の順は楽天→Yahoo!→IGDB", () => {
  expect(DEFAULT_SOURCE_PRIORITY).toEqual(["rakuten", "yahoo", "igdb"]);
});

test("orDefaultSourcePriority：読めたらその順を返す", async () => {
  expect(await orDefaultSourcePriority(Promise.resolve(["igdb", "yahoo", "rakuten"]))).toEqual([
    "igdb",
    "yahoo",
    "rakuten",
  ]);
});

test("orDefaultSourcePriority：読めなかったら初期の順を返す", async () => {
  const order = await orDefaultSourcePriority(Promise.reject(new Error("network")));
  expect(order).toEqual(["rakuten", "yahoo", "igdb"]);
  // 返した配列を書き換えても、初期の順は変わらない
  order.reverse();
  expect(DEFAULT_SOURCE_PRIORITY).toEqual(["rakuten", "yahoo", "igdb"]);
});

test("取得元の画面の名前", () => {
  expect(DEFAULT_SOURCE_PRIORITY.map((id) => SOURCE_LABELS[id].name)).toEqual([
    "楽天ブックス",
    "Yahoo!ショッピング",
    "IGDB",
  ]);
});
