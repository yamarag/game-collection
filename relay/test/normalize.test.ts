import { DEFAULT_PLATFORMS } from "../../scripts/lib/default-platforms";
import {
  PLATFORM_ALIASES,
  cleanProductTitle,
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
