import {
  collection,
  makeConsoleModel,
  makeConsoleUnit,
  platforms,
  work,
} from "@/collection/testHelpers";
import type { Collection } from "@/collection/types";
import { EDITION_WORDS } from "../../relay/src/sources/editions";
import {
  cleanWorkTitle,
  consoleColorEdition,
  editionKey,
  matchPlatform,
  registrationTargets,
  splitEdition,
  splitProductTitle,
  titleKey,
  titleSimilarity,
  workKey,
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

// 古い機種の語（イシュー #42）
test.each([
  ["星のカービィ -DS", "星のカービィ"],
  ["逆転裁判【DS】", "逆転裁判"],
  ["メトロイド (GBA)", "メトロイド"],
  ["モンハン PSP版", "モンハン"],
  ["どうぶつの森【3DS】", "どうぶつの森"],
  ["【ニンテンドーDS】レイトン教授と不思議な町", "レイトン教授と不思議な町"],
  ["ポケットモンスター ハートゴールド (Nintendo DS)", "ポケットモンスター ハートゴールド"],
  ["とびだせ どうぶつの森（ニンテンドー3DS）", "とびだせ どうぶつの森"],
  ["ゼルダの伝説 ふしぎのぼうし ゲームボーイアドバンス版", "ゼルダの伝説 ふしぎのぼうし"],
  ["ファイナルファンタジーX -PS2", "ファイナルファンタジーX"],
  ["ピクミン【ゲームキューブ】", "ピクミン"],
  ["スーパーマリオ64 for NINTENDO64", "スーパーマリオ64"],
  ["ゼルダの伝説 神々のトライフォース（スーパーファミコン）", "ゼルダの伝説 神々のトライフォース"],
  ["バーチャファイター2 -セガサターン", "バーチャファイター2"],
  ["ゼノブレイド for Newニンテンドー3DS版", "ゼノブレイド"],
  ["【New ニンテンドー3DS】ゼノブレイド", "ゼノブレイド"],
  ["テトリス【ゲームボーイ・ゲームボーイカラー】", "テトリス"],
])("cleanWorkTitle は古い機種の語も除く（%s）", (title, expected) => {
  expect(cleanWorkTitle(title)).toBe(expected);
});

// 区切り（-、かっこ、「版」）なしでタイトルの一部になっている語は残す
test.each([
  "マリオカートDS",
  "ドラゴンクエストV 天空の花嫁 DS",
  "ファミコン探偵倶楽部",
  "ゲームボーイウォーズ",
  "スーパーファミコンウォーズ",
  "PSPgo",
  "タイトル ２DS版",
  "ゼルダの伝説 ニューファミコン版",
  "メトロイド ゲームボーイアドバンスSP版",
])("cleanWorkTitle はタイトルの一部の機種の語を残す（%s）", (title) => {
  expect(cleanWorkTitle(title)).toBe(title);
});

// for の後の機種名は、全体を認識できるときだけ除く（途中で切らない）
test.each([
  ["グランツーリスモ7 for PlayStation®5", "グランツーリスモ7 for PlayStation®5"],
  ["タイトル for Nintendo DS Lite", "タイトル for Nintendo DS Lite"],
  ["グランツーリスモ7 for PlayStation(R)5", "グランツーリスモ7 for PlayStation(R)5"],
  ["グランツーリスモ7 for PlayStation(TM)5", "グランツーリスモ7 for PlayStation(TM)5"],
  ["ペルソナ5 ロイヤル for Nintendo Switch【特典付き】", "ペルソナ5 ロイヤル 【特典付き】"],
  ["ピクミン4 for Nintendo Switch 通常版", "ピクミン4 通常版"],
  ["ピクミン4 for Nintendo Switch HAC-P-AMPYA", "ピクミン4 HAC-P-AMPYA"],
  ["タイトル for ゲームボーイポケット", "タイトル for ゲームボーイポケット"],
  ["タイトル for ニンテンドー3DS LL", "タイトル for ニンテンドー3DS LL"],
  ["タイトル for Nintendo DS版", "タイトル"],
  ["ゼルダの伝説 for Nintendo Switch 2通常版", "ゼルダの伝説 通常版"],
  ["タイトル for Game Boy Pocket", "タイトル for Game Boy Pocket"],
  ["タイトル for PlayStation 2 Slim", "タイトル for PlayStation 2 Slim"],
  ["タイトル for ゲームボーイ ポケット", "タイトル for ゲームボーイ ポケット"],
  ["ピクミン4 for Nintendo Switchダウンロード版", "ピクミン4 ダウンロード版"],
  ["ピクミン4 for Nintendo Switch・特典付き", "ピクミン4 ・特典付き"],
  ["ピクミン4 for Nintendo Switchソフト", "ピクミン4 ソフト"],
  ["タイトル for ゲームボーイポケット版", "タイトル for ゲームボーイポケット版"],
  ["メトロイド for Game Boy Advance SP", "メトロイド for Game Boy Advance SP"],
  ["メトロイド for Game Boy micro", "メトロイド for Game Boy micro"],
  ["ASTRO BOT Rescue Mission for PlayStation VR", "ASTRO BOT Rescue Mission for PlayStation VR"],
  ["タイトル for Nintendo DS（Lite）", "タイトル for Nintendo DS（Lite）"],
  ["タイトル for Nintendo Switch 2025年版", "タイトル 2025年版"],
  ["テトリス for ゲームボーイ・ゲームボーイカラー", "テトリス"],
  ["ピクミン4 for Nintendo Switch 1本", "ピクミン4 1本"],
  ["ポケモン for Nintendo Switch ポケットモンスター仕様", "ポケモン ポケットモンスター仕様"],
  ["逆転裁判 for Nintendo DS【Lite】", "逆転裁判 for Nintendo DS【Lite】"],
  ["逆転裁判 for Nintendo DS[Lite]", "逆転裁判 for Nintendo DS[Lite]"],
  [
    "Horizon Call of the Mountain for PlayStation VR2",
    "Horizon Call of the Mountain for PlayStation VR2",
  ],
  ["メトロイド for ゲームボーイアドバンスSP", "メトロイド for ゲームボーイアドバンスSP"],
  ["タイトル for PSP-3000", "タイトル for PSP-3000"],
  ["タイトル for Nintendo 3DS/2DS", "タイトル for Nintendo 3DS/2DS"],
  [
    "保護フィルム for Nintendo Switch 有機ELモデル",
    "保護フィルム for Nintendo Switch 有機ELモデル",
  ],
  ["タイトル for PS one", "タイトル"],
])("cleanWorkTitle は for の後の機種名を途中で切らない（%s）", (title, expected) => {
  expect(cleanWorkTitle(title)).toBe(expected);
});

// 今の機種の表記ゆれ（イシュー #51）
test.each([
  ["スプラトゥーン3【ニンテンドースイッチ】", "スプラトゥーン3"],
  ["マリオカート ワールド【ニンテンドースイッチ2】", "マリオカート ワールド"],
  ["マリオカート ワールド（ニンテンドースイッチ 2）", "マリオカート ワールド"],
  ["マリオカート ワールド スイッチ2版", "マリオカート ワールド"],
  ["グランツーリスモ7 (PlayStation5)", "グランツーリスモ7"],
  ["ゴッド・オブ・ウォー -PlayStation4", "ゴッド・オブ・ウォー"],
  ["メタルギアソリッド4【PlayStation3】", "メタルギアソリッド4"],
  ["タイトル【Xbox Series S】", "タイトル"],
  ["タイトル (Epic Games)", "タイトル"],
  ["タイトル【Battle.net】", "タイトル"],
  ["タイトル for PlayStation5", "タイトル"],
])("cleanWorkTitle は今の機種の表記ゆれも除く（%s）", (title, expected) => {
  expect(cleanWorkTitle(title)).toBe(expected);
});

// 全角の機種の語（イシュー #51）。照合だけ全角と半角を区別せず、タイトルのほかの部分は書き換えない
test.each([
  ["どうぶつの森【３ＤＳ】", "どうぶつの森"],
  ["グランツーリスモ7（ＰＳ５）", "グランツーリスモ7"],
  ["ゼルダの伝説 －Ｓｗｉｔｃｈ", "ゼルダの伝説"],
  ["スプラトゥーン3（Ｎｉｎｔｅｎｄｏ　Ｓｗｉｔｃｈ）", "スプラトゥーン3"],
  ["マリオカート ワールド Ｓｗｉｔｃｈ２版", "マリオカート ワールド"],
  ["ペルソナ5 ロイヤル ｆｏｒ Ｎｉｎｔｅｎｄｏ Ｓｗｉｔｃｈ", "ペルソナ5 ロイヤル"],
  ["タイトル【Ｘｂｏｘ Ｓｅｒｉｅｓ Ｘ｜Ｓ】", "タイトル"],
  ["タイトル（Ｂａｔｔｌｅ．ｎｅｔ）", "タイトル"],
  ["星のカービィ ３DS版", "星のカービィ"],
  ["タイトル for PlayStation５", "タイトル"],
  ["タイトル for PlayStation ２", "タイトル"],
  ["ＦＩＮＡＬ ＦＡＮＴＡＳＹ Ⅹ【ＰＳ２】", "ＦＩＮＡＬ ＦＡＮＴＡＳＹ Ⅹ"],
])("cleanWorkTitle は全角の機種の語も除く（%s）", (title, expected) => {
  expect(cleanWorkTitle(title)).toBe(expected);
});

// 全角でも、区切りなしでタイトルの一部になっている語や、機種名の続きがある for は残す
test.each([
  "マリオカートＤＳ",
  "ドラゴンクエストV 天空の花嫁 ＤＳ",
  "ＰＳＰｇｏ",
  "スイッチ2スポーツ",
  "タイトル (BattleXnet)",
  "タイトル ｆｏｒ Ｎｉｎｔｅｎｄｏ ＤＳ Ｌｉｔｅ",
  "タイトル for PlayStation®５",
  "保護フィルム for Nintendo Switch 有機ＥＬモデル",
])("cleanWorkTitle は全角でもタイトルの一部の機種の語を残す（%s）", (title) => {
  expect(cleanWorkTitle(title)).toBe(title);
});

test("titleKey は全角の機種の語が付いた商品名と付かないタイトルを同じ形にする", () => {
  expect(titleKey("どうぶつの森 －３ＤＳ")).toBe(titleKey("どうぶつの森"));
  expect(titleKey("マリオカートＤＳ")).not.toBe(titleKey("マリオカート"));
});

test("titleKey は古い機種の語が付いた商品名と付かないタイトルを同じ形にする", () => {
  expect(titleKey("星のカービィ -DS")).toBe(titleKey("星のカービィ"));
  expect(titleKey("逆転裁判【DS】")).toBe(titleKey("逆転裁判"));
  expect(titleKey("マリオカートDS")).not.toBe(titleKey("マリオカート"));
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
  const model = makeConsoleModel({
    id: "m1",
    platformId: "sw",
    modelNumber: "HEG-001",
    colorEdition: "ホワイト",
    jan: "4902370548501",
    units: [makeConsoleUnit({ id: "u1", consoleModelId: "m1" })],
  });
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

// 版の目印を、作品名と版の名前に分ける（イシュー #77）
const SPLITS: [product: string, title: string, editionName: string | null][] = [
  ["【初回限定版】星降る丘 -Switch", "星降る丘", "初回限定版"],
  ["星降る丘 限定版", "星降る丘", "限定版"],
  ["星降る丘（通常版）", "星降る丘", "通常版"],
  ["星降る丘限定版", "星降る丘", "限定版"],
  ["《特装版》星降る丘", "星降る丘", "特装版"],
  ["【Switch版】星降る丘", "星降る丘", null],
  // 機種の語との順が違っても、どちらも除く
  ["星降る丘 限定版 -Switch", "星降る丘", "限定版"],
  ["星降る丘 -Switch【限定版】", "星降る丘", "限定版"],
  ["星降る丘 -Switch 限定版", "星降る丘", "限定版"],
  ["星降る丘 for Nintendo Switch 通常版", "星降る丘", "通常版"],
  ["星降る丘 for Nintendo Switch通常版", "星降る丘", "通常版"],
  ["星降る丘【PS5 通常版】", "星降る丘", "通常版"],
  ["サルの冒険 PlayStation the Best -PS2", "サルの冒険", "PlayStation the Best"],
  ["サルの冒険 the Best", "サルの冒険", "the Best"],
  ["Star: Deluxe Edition", "Star", "Deluxe Edition"],
  ["Star Collector’s Edition", "Star", "Collector’s Edition"],
  ["【数量限定版】星降る丘 豪華版", "星降る丘", "数量限定版 豪華版"],
  ["【限定版】星降る丘 限定版", "星降る丘", "限定版"],
  ["【the Best】サルの冒険 the Best -PS2", "サルの冒険", "the Best"],
  // 日本語の語は、作品名にすき間なく続いていても分ける
  ["スターデラックスエディション", "スター", "デラックスエディション"],
  ["ABCコレクターズエディション", "ABC", "コレクターズエディション"],
  // 前に付く言葉も版の名前に入れ、作品名に切れ端を残さない
  ["星降る丘 期間限定版", "星降る丘", "期間限定版"],
  ["星降る丘 完全数量限定版", "星降る丘", "完全数量限定版"],
  ["星降る丘 完全受注生産限定版 -Switch", "星降る丘", "完全受注生産限定版"],
  ["星降る丘 10周年記念限定版", "星降る丘", "10周年記念限定版"],
  ["星降る丘 デジタルデラックスエディション", "星降る丘", "デジタルデラックスエディション"],
  ["Star Digital Deluxe Edition", "Star", "Digital Deluxe Edition"],
  ["サルの冒険 PlayStation Vita the Best", "サルの冒険", "PlayStation Vita the Best"],
  ["サルの冒険 PlayStation®3 the Best", "サルの冒険", "PlayStation®3 the Best"],
  ["サルの冒険 PlayStation(R)3 the Best", "サルの冒険", "PlayStation(R)3 the Best"],
  // 括弧の中の括弧と、除いた後の空の括弧・記号
  ["【初回限定版(特典付き)】星降る丘", "星降る丘", "初回限定版"],
  ["星降る丘 [限定版（DVD付）]", "星降る丘", "限定版"],
  ["星降る丘 限定版( )", "星降る丘", "限定版"],
  ["星降る丘 〜限定版〜", "星降る丘", "限定版"],
  ["星降る丘 ～限定版～", "星降る丘", "限定版"],
  ["星降る丘 -限定版-", "星降る丘", "限定版"],
  ["星降る丘 - 限定版 - Switch", "星降る丘", "限定版"],
  ["星降る丘 〜限定版〜 -Switch", "星降る丘", "限定版"],
  ["限定版 - 星降る丘", "星降る丘", "限定版"],
  // 版の目印だけなら、作品名が空にならないよう元のまま
  ["【限定版】", "【限定版】", null],
  ["限定版", "限定版", null],
  // 作品名の一部は残す
  [
    "ゼノブレイド ディフィニティブ・エディション",
    "ゼノブレイド ディフィニティブ・エディション",
    null,
  ],
  ["限定版の秘密", "限定版の秘密", null],
  ["The Best of Star", "The Best of Star", null],
  ["Star Limited Editions", "Star Limited Editions", null],
  ["星降る丘（赤）", "星降る丘（赤）", null],
  ["スター：リターンズ", "スター：リターンズ", null],
];

test.each(SPLITS)("splitProductTitle(%s)", (product, title, editionName) => {
  expect(splitProductTitle(product)).toEqual({ title, editionName });
});

test.each(SPLITS)("titleKey は、分ける前と後で同じ（%s）", (product, title) => {
  expect(titleKey(product)).toBe(titleKey(title));
});

test.each(EDITION_WORDS)("版の語の一覧のどれも版の名前に分け、比べるときも除く（%s）", (word) => {
  expect(splitProductTitle(`星降る丘 ${word}`)).toEqual({ title: "星降る丘", editionName: word });
  expect(titleKey(`星降る丘 ${word}`)).toBe(titleKey("星降る丘"));
});

test.each([
  ["Star Limited Editions", "Star s"],
  ["The Best of Star", "of Star"],
  ["限定版の秘密", "の秘密"],
])("titleKey は、作品名の一部として残した版の語を除かない（%s）", (title, other) => {
  expect(titleKey(title)).not.toBe(titleKey(other));
});

test("splitEdition は版の目印だけを分け、機種の語は残す", () => {
  expect(splitEdition("星降る丘 限定版 -Switch")).toEqual({
    title: "星降る丘 -Switch",
    editionName: "限定版",
  });
  expect(splitEdition("星降る丘  -Switch")).toEqual({
    title: "星降る丘  -Switch",
    editionName: null,
  });
});

test("editionKey は表記の違いを無視し、通常版と版の名前なしを同じにする", () => {
  expect(editionKey("Ｄｅｌｕｘｅ Edition")).toBe(editionKey("deluxe edition"));
  expect(editionKey("通常版")).toBe(editionKey(null));
  expect(editionKey("限定版")).not.toBe(editionKey(null));
});

test("workKey は版の目印・機種の語・かなの違いを無視し、ほかの括弧の中は区別する", () => {
  expect(workKey("【限定版】ホシフル -Switch")).toBe(workKey("ほしふる"));
  expect(workKey("星降る丘（赤）")).not.toBe(workKey("星降る丘（緑）"));
});
