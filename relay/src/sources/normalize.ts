// 検索語・商品名・機種名を整える。Workers 専用の API は使わない
import { BUDGET_WORDS, EDITION_WORDS } from "./editions";

const JAN_PATTERN = /^(\d{8}|\d{13})$/;

/** 全角・ハイフン・空白を直して、8桁か13桁の JAN にする。直せなければ null */
export function normalizeJan(input: string): string | null {
  const digits = input.normalize("NFKC").replace(/[\s\-‐‑–—−ー]/g, "");
  return JAN_PATTERN.test(digits) ? digits : null;
}

/** タイトル検索の語。全角英数を半角に、空白を1つに。空か100文字を超えたら null */
export function normalizeTitleQuery(input: string): string | null {
  const s = input.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (s.length === 0 || Array.from(s).length > 100) return null;
  return s;
}

const BRACKETED = /【[^】]*】|\[[^\]]*\]|《[^》]*》/g;
const SHOP_WORDS =
  /新品|中古|送料無料|即日発送|あす楽|メール便|ポイント\d+倍|(?:早期)?購入特典(?:付き)?|特典(?:付き)?/g;

/**
 * お店ごとの飾り（【】で囲んだ宣伝文句、「新品」「送料無料」など）を取り除く。
 * 版の目印の括弧は【初回限定版】の形で残し、画面側で版の名前に分ける
 */
export function cleanProductTitle(raw: string): string {
  const original = raw.trim();
  const cleaned = original
    .normalize("NFKC")
    .replace(BRACKETED, (bracketed) => {
      const label = editionLabel(bracketed.slice(1, -1).replace(SHOP_WORDS, " "));
      return label ? `【${label}】` : " ";
    })
    .replace(SHOP_WORDS, " ")
    // お店の語だけが入っていた括弧（「(特典付き)」など）は、空のまま残さない
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : original;
}

// 別名 → 機種マスターの初期値（scripts/lib/default-platforms.ts）の名前。
// 別名は NFKC＋小文字で書く。長いものから照合する。
export const PLATFORM_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["nintendo switch 2", "Nintendo Switch 2"],
  ["nintendo switch2", "Nintendo Switch 2"],
  ["ニンテンドースイッチ 2", "Nintendo Switch 2"],
  ["ニンテンドースイッチ2", "Nintendo Switch 2"],
  ["スイッチ2", "Nintendo Switch 2"],
  ["switch 2", "Nintendo Switch 2"],
  ["switch2", "Nintendo Switch 2"],
  ["nintendo switch", "Nintendo Switch"],
  ["ニンテンドースイッチ", "Nintendo Switch"],
  ["switch", "Nintendo Switch"],
  ["playstation 5", "PlayStation 5"],
  ["playstation5", "PlayStation 5"],
  ["ps5", "PlayStation 5"],
  ["playstation 4", "PlayStation 4"],
  ["playstation4", "PlayStation 4"],
  ["ps4", "PlayStation 4"],
  ["playstation 3", "PlayStation 3"],
  ["playstation3", "PlayStation 3"],
  ["ps3", "PlayStation 3"],
  ["playstation 2", "PlayStation 2"],
  ["playstation2", "PlayStation 2"],
  ["ps2", "PlayStation 2"],
  ["playstation vita", "PlayStation Vita"],
  ["ps vita", "PlayStation Vita"],
  ["psvita", "PlayStation Vita"],
  ["playstation portable", "PSP"],
  ["psp", "PSP"],
  ["playstation", "PlayStation"],
  ["ps1", "PlayStation"],
  ["ps", "PlayStation"],
  ["xbox series x|s", "Xbox Series X|S"],
  ["xbox series x", "Xbox Series X|S"],
  ["xbox series s", "Xbox Series X|S"],
  ["xbox one", "Xbox One"],
  ["xbox 360", "Xbox 360"],
  ["xbox360", "Xbox 360"],
  ["wii u", "Wii U"],
  ["wiiu", "Wii U"],
  ["wii", "Wii"],
  ["ニンテンドー3ds", "ニンテンドー3DS"],
  ["nintendo 3ds", "ニンテンドー3DS"],
  ["3ds", "ニンテンドー3DS"],
  ["ニンテンドーds", "ニンテンドーDS"],
  ["nintendo ds", "ニンテンドーDS"],
  ["ds", "ニンテンドーDS"],
  ["ゲームボーイアドバンス", "ゲームボーイアドバンス"],
  ["game boy advance", "ゲームボーイアドバンス"],
  ["gba", "ゲームボーイアドバンス"],
  ["ゲームボーイカラー", "ゲームボーイ・ゲームボーイカラー"],
  ["ゲームボーイ", "ゲームボーイ・ゲームボーイカラー"],
  ["game boy color", "ゲームボーイ・ゲームボーイカラー"],
  ["game boy", "ゲームボーイ・ゲームボーイカラー"],
  ["gbc", "ゲームボーイ・ゲームボーイカラー"],
  ["ゲームキューブ", "ニンテンドーゲームキューブ"],
  ["gamecube", "ニンテンドーゲームキューブ"],
  ["nintendo 64", "NINTENDO64"],
  ["nintendo64", "NINTENDO64"],
  ["ニンテンドー64", "NINTENDO64"],
  ["n64", "NINTENDO64"],
  ["super nintendo entertainment system", "スーパーファミコン"],
  ["スーパーファミコン", "スーパーファミコン"],
  ["super famicom", "スーパーファミコン"],
  ["sfc", "スーパーファミコン"],
  ["snes", "スーパーファミコン"],
  ["nintendo entertainment system", "ファミリーコンピュータ"],
  ["ファミリーコンピュータ", "ファミリーコンピュータ"],
  ["family computer", "ファミリーコンピュータ"],
  ["ファミコン", "ファミリーコンピュータ"],
  ["famicom", "ファミリーコンピュータ"],
  ["メガドライブ", "メガドライブ"],
  ["mega drive", "メガドライブ"],
  ["megadrive", "メガドライブ"],
  ["セガサターン", "セガサターン"],
  ["sega saturn", "セガサターン"],
  ["ドリームキャスト", "ドリームキャスト"],
  ["dreamcast", "ドリームキャスト"],
  ["pcエンジン", "PCエンジン"],
  ["pc engine", "PCエンジン"],
  ["pcengine", "PCエンジン"],
  ["steam", "Steam（PC）"],
  ["epic games", "Epic Games Store（PC）"],
  ["battle.net", "Battle.net（PC）"],
];

const SORTED_ALIASES = [...PLATFORM_ALIASES].sort((a, b) => b[0].length - a[0].length);
const ALNUM = /[a-z0-9]/;

// 英数で始まる・終わる別名は、隣が英数でないときだけ一致させる（"DS" が "DSLR" に当たらないように）
function matchesAt(text: string, alias: string, index: number): boolean {
  const before = text[index - 1];
  const after = text[index + alias.length];
  if (ALNUM.test(alias[0]) && before !== undefined && ALNUM.test(before)) return false;
  if (ALNUM.test(alias[alias.length - 1]) && after !== undefined && ALNUM.test(after)) return false;
  return true;
}

/** 取得元の機種名や商品名から、機種マスターの初期値の名前を推測する。わからなければ null */
export function guessPlatform(text: string | null | undefined): string | null {
  if (!text) return null;
  const lower = text.normalize("NFKC").toLowerCase();
  for (const [alias, name] of SORTED_ALIASES) {
    let index = lower.indexOf(alias);
    while (index !== -1) {
      if (matchesAt(lower, alias, index)) return name;
      index = lower.indexOf(alias, index + 1);
    }
  }
  return null;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const either = (words: readonly string[]) => words.map(escapeRegExp).join("|");

// 版の目印の括弧に一緒に書かれる機種（PS5 通常版、限定版/Switch、Switch版、PS4ソフト 通常版）
const PLATFORM = `(?:new\\s*)?(?:${either([...SORTED_ALIASES.map(([alias]) => alias), "windows", "mac", "pc"])})`;
const PLATFORM_SUFFIX = "(?:\\s*(?:版|ソフト|専用|用))*";
const SEPARATOR = "[-\\s/・,、&+]";
const LEADING_PLATFORM = new RegExp(
  `^${PLATFORM}${PLATFORM_SUFFIX}(?:${SEPARATOR}+|$|(?=(?:${either(EDITION_WORDS)})$))`,
  "i",
);
const TRAILING_PLATFORM = new RegExp(`${SEPARATOR}+${PLATFORM}${PLATFORM_SUFFIX}$`, "i");
// 機種の語を除くと意味が変わるもの（Nintendo Switch 2 Edition、PlayStation the Best）
const NEEDS_PLATFORM = new RegExp(`^(?:edition|エディション|${either(BUDGET_WORDS)})$`, "i");
const FORMAT = /^(?:ダウンロード|DL|パッケージ)版$/i;
const EDITION_END = new RegExp(`(?:版|エディション|edition|${either(EDITION_WORDS)})$`, "i");

function singleLabel(text: string): string | null {
  let label = text.trim();
  for (const pattern of [LEADING_PLATFORM, TRAILING_PLATFORM]) {
    for (;;) {
      const rest = label.replace(pattern, "");
      if (rest === label || NEEDS_PLATFORM.test(rest)) break;
      label = rest;
    }
  }
  return EDITION_END.test(label) && !FORMAT.test(label) ? label : null;
}

/**
 * 括弧の中身が版の目印なら、版の名前にして返す。一緒に書かれた機種の語やほかの言葉
 * （初回限定版(特典付き)、初回限定版/特典なし）は除く。
 * 機種だけ（Switch版）、形態だけ（ダウンロード版）、ほかの飾りは null
 */
export function editionLabel(text: string): string | null {
  const labels = text
    .replace(/[®™]/g, "")
    .normalize("NFKC")
    .replace(/\((?:R|TM)\)/gi, "")
    .replace(/\s+/g, " ")
    .split(/[()/+&、]/)
    .flatMap((part) => singleLabel(part) ?? []);
  return labels.length > 0 ? [...new Set(labels)].join(" ") : null;
}
