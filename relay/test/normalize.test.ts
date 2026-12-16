import { DEFAULT_PLATFORMS } from "../../scripts/lib/default-platforms";
import {
  PLATFORM_ALIASES,
  cleanProductTitle,
  editionLabel,
  guessPlatform,
  normalizeJan,
  normalizeTitleQuery,
} from "../src/sources/normalize";

test.each([
  ["4902370548495", "4902370548495"],
  ["４９０２３７０５４８４９５", "4902370548495"],
  [" 4902370-548495 ", "4902370548495"],
  ["4902370ー548495", "4902370548495"],
  ["49023705", "49023705"],
  ["0123456789012", "0123456789012"],
])("normalizeJan(%s)", (input, expected) => expect(normalizeJan(input)).toBe(expected));

test.each(["490237054849", "49023705484951", "ABCDEFGHIJKLM", ""])(
  "normalizeJan は %s を null にする",
  (v) => expect(normalizeJan(v)).toBeNull(),
);

test("normalizeTitleQuery は全角英数を半角に、空白を整える", () =>
  expect(normalizeTitleQuery("　ゼルダの伝説　ＢＯＴＷ  ")).toBe("ゼルダの伝説 BOTW"));

test("normalizeTitleQuery は空と101文字以上を null にする", () => {
  expect(normalizeTitleQuery("   ")).toBeNull();
  expect(normalizeTitleQuery("あ".repeat(100))).toBe("あ".repeat(100));
  expect(normalizeTitleQuery("あ".repeat(101))).toBeNull();
});

test("cleanProductTitle はお店の飾りを取り除く", () => {
  expect(
    cleanProductTitle(
      "【新品】【送料無料】ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch ポイント10倍",
    ),
  ).toBe("ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch");
  expect(cleanProductTitle("[PS5] グランツーリスモ7 早期購入特典付き")).toBe("グランツーリスモ7");
  expect(cleanProductTitle("《中古》スーパーマリオ64 即日発送 メール便")).toBe("スーパーマリオ64");
});

// 版の目印（イシュー #77）
test.each([
  ["初回限定版", "初回限定版"],
  ["コレクターズエディション", "コレクターズエディション"],
  ["Deluxe Edition", "Deluxe Edition"],
  ["北米版", "北米版"],
  ["Nintendo Switch 2 Edition", "Nintendo Switch 2 Edition"],
  ["PlayStation the Best", "PlayStation the Best"],
  // 機種の語は版の名前に入れない
  ["PS5 通常版", "通常版"],
  ["Switch版 限定版", "限定版"],
  ["Switch通常版", "通常版"],
  ["限定版/Switch", "限定版"],
  ["限定版 PS5版", "限定版"],
  ["限定版-PS5", "限定版"],
  ["PS4ソフト 通常版", "通常版"],
  ["Nintendo Switch用 限定版", "限定版"],
  ["PlayStation®5 通常版", "通常版"],
  ["PlayStation(R)5 通常版", "通常版"],
  // 一緒に書かれたほかの言葉は除く
  ["初回限定版(特典付き)", "初回限定版"],
  ["初回限定版（DVD付）", "初回限定版"],
  ["初回限定版/特典なし", "初回限定版"],
  ["特典あり+限定版", "限定版"],
  ["Switch(通常版)", "通常版"],
  ["コレクターズ・エディション", "コレクターズ・エディション"],
])("editionLabel(%s)", (text, name) => expect(editionLabel(text)).toBe(name));

test.each([
  "",
  "特典付き",
  "新品",
  "版権元公認",
  "Switch版",
  "New ニンテンドー3DS版",
  "PS4/PS5版",
  "PC版",
  "PS5",
  "PlayStation®5版",
  "PS4ソフト",
  "ダウンロード版",
  "Switch ダウンロード版",
  "DL版",
  "パッケージ版",
])("editionLabel は版の目印でない %s を null にする", (text) =>
  expect(editionLabel(text)).toBeNull(),
);

test.each([
  ["【送料無料】【初回限定版】星降る丘 -Switch", "【初回限定版】星降る丘 -Switch"],
  ["星降る丘 [限定版]", "星降る丘 【限定版】"],
  ["《限定版》星降る丘", "【限定版】星降る丘"],
  ["【初回限定版 特典付き】星降る丘", "【初回限定版】星降る丘"],
  ["【PS5 通常版】星降る丘", "【通常版】星降る丘"],
  ["【特典付き】星降る丘【Switch版】", "星降る丘"],
  ["【初回限定版(特典付き)】星降る丘", "【初回限定版】星降る丘"],
  ["【初回限定版（特典DVD付）】星降る丘", "【初回限定版】星降る丘"],
  ["星降る丘 限定版(特典付き)", "星降る丘 限定版"],
])("cleanProductTitle は版の目印の括弧だけを残す（%s）", (raw, title) =>
  expect(cleanProductTitle(raw)).toBe(title),
);

test("cleanProductTitle は全部消えるなら元の文字列を返す", () => {
  expect(cleanProductTitle(" 【新品】 ")).toBe("【新品】");
});

test.each([
  ["Nintendo Switch", "Nintendo Switch"],
  ["Nintendo Switch 2", "Nintendo Switch 2"],
  ["【新品】マリオカート ワールド Switch2", "Nintendo Switch 2"],
  ["ニンテンドースイッチ", "Nintendo Switch"],
  ["PS5", "PlayStation 5"],
  ["PlayStation 5", "PlayStation 5"],
  ["PS4ソフト", "PlayStation 4"],
  ["PSVita", "PlayStation Vita"],
  ["3DS", "ニンテンドー3DS"],
  ["Xbox Series X", "Xbox Series X|S"],
  ["WiiU", "Wii U"],
  ["Wii", "Wii"],
  ["nintendo switch", "Nintendo Switch"],
  ["Steam", "Steam（PC）"],
])("guessPlatform(%s)", (text, name) => expect(guessPlatform(text)).toBe(name));

test("guessPlatform は推測できなければ null", () => {
  expect(guessPlatform("DSLR カメラ用")).toBeNull();
  expect(guessPlatform("ボードゲーム")).toBeNull();
  expect(guessPlatform("")).toBeNull();
  expect(guessPlatform(null)).toBeNull();
  expect(guessPlatform(undefined)).toBeNull();
});

test("guessPlatform が返す名前は、すべて機種マスターの初期値にある", () => {
  const names = new Set(DEFAULT_PLATFORMS.map((p) => p.name));
  for (const [, name] of PLATFORM_ALIASES) expect(names).toContain(name);
});
