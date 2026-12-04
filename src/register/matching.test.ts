import { collection, platforms, work } from "@/collection/testHelpers";
import type { Collection, ConsoleModel } from "@/collection/types";
import {
  cleanWorkTitle,
  consoleColorEdition,
  matchPlatform,
  registrationTargets,
  titleSimilarity,
} from "./matching";

test.each([
  [
    "ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch",
    "ゼルダの伝説 ティアーズ オブ ザ キングダム",
  ],
  ["【PS5】グランツーリスモ7", "グランツーリスモ7"],
  ["マリオカート ワールド Switch2版", "マリオカート ワールド"],
  ["星のカービィ (Nintendo Switch)", "星のカービィ"],
  ["ペルソナ5 ロイヤル for Nintendo Switch", "ペルソナ5 ロイヤル"],
  ["ファイナルファンタジーX/X-2 HD Remaster ／PS4", "ファイナルファンタジーX/X-2 HD Remaster"],
  ["Switch", "Switch"],
  ["スイッチスポーツ", "スイッチスポーツ"],
])("cleanWorkTitle(%s)", (title, expected) => {
  expect(cleanWorkTitle(title)).toBe(expected);
});

test("matchPlatform は機種マスターの初期値の名前が同じ機種を選ぶ", () => {
  expect(matchPlatform(platforms, { platformName: "Nintendo Switch", rawPlatform: "Switch" })).toBe(
    "sw",
  );
});

test("matchPlatform は名前が合わなければ取得元の機種名を名前か略称と比べる", () => {
  expect(matchPlatform(platforms, { platformName: null, rawPlatform: "ｐｓ４" })).toBe("ps4");
  expect(matchPlatform(platforms, { platformName: "Steam（PC）", rawPlatform: "steam" })).toBe(
    "steam",
  );
});

test("matchPlatform はどれにも合わなければ null", () => {
  expect(matchPlatform(platforms, { platformName: "Wii U", rawPlatform: "Wii U" })).toBeNull();
  expect(matchPlatform(platforms, { platformName: null, rawPlatform: null })).toBeNull();
});

function withJan(c: Collection, editionId: string, jan: string): Collection {
  return {
    ...c,
    works: c.works.map((w) => ({
      ...w,
      editions: w.editions.map((e) => (e.id === editionId ? { ...e, jan } : e)),
    })),
  };
}

test("同じ JAN の版があれば「◯本目」の候補を先頭に出す", () => {
  const c = withJan(
    collection([work("w1", "星降る丘", [{ pf: "sw", copies: 2 }])]),
    "w1-e0",
    "4902370548495",
  );
  const targets = registrationTargets(c, { kind: "soft", jan: "4902370548495", title: "星降る丘" });
  expect(targets[0]).toEqual({
    kind: "edition",
    editionId: "w1-e0",
    workTitle: "星降る丘",
    platformId: "sw",
    copies: 2,
    wishlisted: false,
  });
  // 同じ JAN の版を持つ作品は「別の版として追加」には出さない
  expect(targets.filter((t) => t.kind === "work")).toEqual([]);
});

test("購入予定にだけある版も候補に出し、wishlisted を true にする", () => {
  const base = withJan(
    collection([work("w1", "星降る丘", [{ pf: "sw", copies: 0 }])]),
    "w1-e0",
    "4902370548495",
  );
  const c = { ...base, wishlistEditionIds: ["w1-e0"] };
  const [target] = registrationTargets(c, { kind: "soft", jan: "4902370548495", title: "x" });
  expect(target).toMatchObject({ kind: "edition", copies: 0, wishlisted: true });
});

test("似たタイトルの作品を候補に出す（機種の語・ローマ数字・かなの違いを無視）", () => {
  const c = collection([
    work("w1", "ドラゴンクエストXI 過ぎ去りし時を求めて", [{ pf: "ps4", copies: 1 }]),
    work("w2", "星降る丘", [{ pf: "sw", copies: 1 }]),
  ]);
  const targets = registrationTargets(c, {
    kind: "soft",
    jan: null,
    title: "ドラゴンクエストⅪ 過ぎ去りし時を求めて S -Switch",
  });
  expect(targets).toEqual([
    { kind: "work", workId: "w1", title: "ドラゴンクエストXI 過ぎ去りし時を求めて", score: 1 },
  ]);
});

test("限定版などの版の語を除いて比べる", () => {
  const c = collection([work("w1", "ほしふるおか", [{ pf: "ps4", copies: 1 }])]);
  const [target] = registrationTargets(c, { kind: "soft", jan: null, title: "星降る丘" });
  expect(target).toBeUndefined();
  const c2 = collection([work("w1", "ホシフルオカ", [{ pf: "ps4", copies: 1 }])]);
  expect(
    registrationTargets(c2, { kind: "soft", jan: null, title: "ほしふるおか 限定版" }),
  ).toEqual([{ kind: "work", workId: "w1", title: "ホシフルオカ", score: 1 }]);
});

test("似ていない作品や、短い語を含むだけの作品は出さない", () => {
  const c = collection([
    work("w1", "ボードゲーム大全", [{ pf: "sw", copies: 1 }]),
    work("w2", "マリオ", [{ pf: "sw", copies: 1 }]),
  ]);
  expect(
    registrationTargets(c, { kind: "soft", jan: null, title: "マリオカート ワールド 豪華セット" }),
  ).toEqual([]);
});

test("似た作品は点の高い順に3件まで", () => {
  const c = collection([
    work("a", "星降る丘の物語", [{ pf: "sw", copies: 1 }]),
    work("b", "星降る丘の物語2", [{ pf: "sw", copies: 1 }]),
    work("c", "星降る丘の物語3", [{ pf: "sw", copies: 1 }]),
    work("d", "星降る丘の物語4", [{ pf: "sw", copies: 1 }]),
  ]);
  const targets = registrationTargets(c, { kind: "soft", jan: null, title: "星降る丘の物語" });
  expect(targets).toHaveLength(3);
  expect(targets[0]).toMatchObject({ kind: "work", workId: "a", score: 1 });
});

test("titleSimilarity は同じなら1、まったく違えば0に近い", () => {
  expect(titleSimilarity("星降る丘", "星降る丘")).toBe(1);
  expect(titleSimilarity("星降る丘", "海底都市")).toBe(0);
});

test("ゲーム機は同じ JAN の機種の情報を候補に出す", () => {
  const model: ConsoleModel = {
    id: "m1",
    platformId: "sw",
    modelNumber: "HEG-001",
    colorEdition: "ホワイト",
    jan: "4902370548501",
    units: [
      {
        id: "u1",
        consoleModelId: "m1",
        condition: 3,
        hasBox: true,
        hasManual: true,
        hasAccessories: true,
        memo: "",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  };
  const c = collection([], [model]);
  expect(registrationTargets(c, { kind: "console", jan: "4902370548501", title: "" })).toEqual([
    { kind: "model", modelId: "m1", platformId: "sw", units: 1 },
  ]);
  expect(registrationTargets(c, { kind: "console", jan: null, title: "Nintendo Switch" })).toEqual(
    [],
  );
});

test.each([
  ["Nintendo Switch（有機ELモデル） ホワイト", ["Nintendo Switch"], "（有機ELモデル） ホワイト"],
  ["PlayStation 5 デジタル・エディション", ["PlayStation 5", "PS5"], "デジタル・エディション"],
  ["nintendo switch lite ターコイズ", ["Nintendo Switch"], "lite ターコイズ"],
  ["Nintendo Switch", ["Nintendo Switch"], ""],
  ["ゲームボーイ", [null], "ゲームボーイ"],
])("consoleColorEdition(%s)", (title, words, expected) => {
  expect(consoleColorEdition(title, words)).toBe(expected);
});
