// 取得元の候補を、手元のコレクションに合わせる：機種の対応づけ、作品のタイトルと版の名前、登録先の候補
import { BUDGET_WORDS, EDITION_MODIFIERS, EDITION_WORDS } from "../../relay/src/sources/editions";
import { editionLabel } from "../../relay/src/sources/normalize";
import { normalizeForSearch } from "@/collection/search";
import type { Collection, Platform } from "@/collection/types";

// 英数字（全角も）とカタカナ（中黒は区切りなので除く）。語の境目を見るのに使う
const ALNUM = "A-Za-z0-9Ａ-Ｚａ-ｚ０-９";
const KATAKANA = "\\u30A1-\\u30FA\\u30FC";

// 半角の英数字・記号には、対応する全角の文字（Ａ、３、｜、．）にも合わせる。空白は全角の空白にも合わせる。
// 照合だけ全角と半角を区別せず、タイトルの残りは書き換えない（NFKC をかけると、残す部分の見た目も変わるため）
function widthInsensitive(text: string): string {
  return [...text]
    .map((char) => {
      if (char === " ") return "[ \\u3000]";
      const code = char.charCodeAt(0);
      if (code <= 0x20 || code >= 0x7f) return char;
      const half = /[A-Za-z0-9]/.test(char) ? char : `\\${char}`;
      return `[${half}${String.fromCharCode(code + 0xfee0)}]`;
    })
    .join("");
}

// 語の境目でだけ合わせる。英数字で始まる・終わる語は隣が英数字でないとき（中継役の guessPlatform と同じ）、
// カタカナで始まる・終わる語は隣がカタカナ・英数字でないときだけ合う（カタカナの境目はここで足したもの）。
// 長い機種名の途中の短い語（ゲームボーイアドバンスSP の ゲームボーイ、ニューファミコン の ファミコン）を除かない
function bounded(word: string): string {
  const side = (char: string) =>
    new RegExp(`[${ALNUM}]`).test(char)
      ? `[${ALNUM}]`
      : new RegExp(`[${KATAKANA}]`).test(char)
        ? `[${ALNUM}${KATAKANA}]`
        : null;
  const before = side(word[0]);
  const after = side(word[word.length - 1]);
  return `${before ? `(?<!${before})` : ""}${widthInsensitive(word)}${after ? `(?!${after})` : ""}`;
}

// 商品名に付く機種の語（長い順に並べ替えて、長いものから照合する）。古い機種の語は、機種マスターの初期値
// （scripts/lib/default-platforms.ts）と中継役の guessPlatform の別名（relay/src/sources/normalize.ts）から選ぶ。
// GB・GC・FC・MD・SS・DC・64 のような短い略称は、ほかの語とまぎれやすいので入れない。
// 語は正規表現ではなくそのままの文字で書く（記号は widthInsensitive で文字として扱う）
const PLATFORM_WORDS = [
  "Nintendo Switch 2",
  "Nintendo Switch2",
  "ニンテンドースイッチ 2",
  "ニンテンドースイッチ2",
  "スイッチ2",
  "Switch 2",
  "Switch2",
  "Nintendo Switch",
  "ニンテンドースイッチ",
  "Switch",
  "PlayStation Vita",
  "PlayStation 5",
  "PlayStation5",
  "PlayStation 4",
  "PlayStation4",
  "PlayStation 3",
  "PlayStation3",
  "PS Vita",
  "PSVita",
  "PS5",
  "PS4",
  "PS3",
  "PlayStation Portable",
  "PlayStation 2",
  "PlayStation2",
  "PlayStation",
  "PS2",
  "PS one",
  "PSone",
  "PS1",
  "PSP",
  "PS",
  "New ニンテンドー3DS",
  "Newニンテンドー3DS",
  "New Nintendo 3DS",
  "ニンテンドー3DS",
  "Nintendo 3DS",
  "3DS",
  "ニンテンドーDS",
  "Nintendo DS",
  "DS",
  "ゲームボーイアドバンス",
  "Game Boy Advance",
  "GBA",
  "ゲームボーイ・ゲームボーイカラー",
  "ゲームボーイカラー",
  "ゲームボーイ",
  "Game Boy Color",
  "Game Boy",
  "GBC",
  "ニンテンドーゲームキューブ",
  "ゲームキューブ",
  "GameCube",
  "NINTENDO64",
  "Nintendo 64",
  "ニンテンドー64",
  "N64",
  "スーパーファミコン",
  "Super Famicom",
  "SFC",
  "SNES",
  "ファミリーコンピュータ",
  "Family Computer",
  "ファミコン",
  "Famicom",
  "メガドライブ",
  "Mega Drive",
  "MegaDrive",
  "セガサターン",
  "Sega Saturn",
  "ドリームキャスト",
  "Dreamcast",
  "PCエンジン",
  "PC Engine",
  "PCEngine",
  "Xbox Series X|S",
  "Xbox Series X",
  "Xbox Series S",
  "Xbox One",
  "Xbox 360",
  "Xbox360",
  "Wii U",
  "WiiU",
  "Wii",
  "Steam",
  "Epic Games",
  "Battle.net",
]
  .sort((a, b) => b.length - a.length)
  .map(bounded)
  .join("|");

const OPEN = "[\\(（【\\[［]";
const CLOSE = "[\\)）】\\]］]";
// 機種名の続き（for の後の機種名を途中で切らないため）：
// - すき間なく続く英数字・®・™・(R)・(TM)（for PlayStation®5）と、-・/ の後の英数字（for PSP-3000、for Nintendo 3DS/2DS）
// - 空白の後の単独の1けたの数字（for PlayStation ２。2025年版、1本 は除く）
// - 型の語（for Nintendo DS Lite、for Nintendo DS【Lite】、for PlayStation VR2、for ゲームボーイ ポケット）。
//   語の途中は除く（for Nintendo Switch ポケットモンスター仕様）。有機EL は後ろに語が続いてもよい（有機ELモデル）
// ソフト・ダウンロード版 などの語は続きではないので、機種名を除く
const MODEL_WORDS =
  "Lite|LL|XL|SP|micro|VR|Pocket|Slim|Pro|Color|Light|Mini|ライト|ポケット|カラー|ミニ"
    .split("|")
    .map(widthInsensitive)
    .join("|");
const PLATFORM_CONTINUES = [
  `[${ALNUM}®™]`,
  `[(（](?:${widthInsensitive("R")}|${widthInsensitive("TM")})[)）]`,
  `[-‐－/／][${ALNUM}]`,
  `\\s+[0-9０-９](?=\\s|$|${OPEN}|${CLOSE})`,
  `\\s*${OPEN}?\\s*(?:${MODEL_WORDS})(?![A-Za-zＡ-Ｚａ-ｚ${KATAKANA}])`,
  `\\s*${OPEN}?\\s*有機${widthInsensitive("EL")}`,
].join("|");

const PLATFORM_PATTERNS = [
  // 【PS5】、(Nintendo Switch)、（Switch版）
  new RegExp(`\\s*${OPEN}\\s*(?:${PLATFORM_WORDS})\\s*(?:版|ソフト)?\\s*${CLOSE}\\s*`, "gi"),
  // 末尾の -Switch、／PS4
  new RegExp(`\\s*[-－―–/／|｜]\\s*(?:${PLATFORM_WORDS})\\s*(?:版)?\\s*$`, "i"),
  // for Nintendo Switch、for Nintendo DS版（版までまとめて除くため、下の「版」より先に当てる）。
  // 機種名は、語の境目で合う最長のものに先読みで確定し、短い語に戻らない
  // （for Nintendo Switch 2通常版 を 2 だけ残さない。for Nintendo Switch 2025年版 は Nintendo Switch で確定する）。
  // 機種名に続きがあれば途中で切らずに残す
  new RegExp(
    `\\s+${widthInsensitive("for")}\\s+(?=((?:${PLATFORM_WORDS})(?:\\s*版)?))\\1(?!${PLATFORM_CONTINUES})`,
    "gi",
  ),
  // Switch2版（語の途中は除く：２DS版 の DS、ニューファミコン版 の ファミコン だけを除かない）
  new RegExp(`\\s*(?:${PLATFORM_WORDS})\\s*版`, "gi"),
];

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** 取得元の商品名から機種の語を除き、作品のタイトルにする。全部消えたら元の文字列 */
export function cleanWorkTitle(title: string): string {
  let result = title;
  for (const pattern of PLATFORM_PATTERNS) result = result.replace(pattern, " ");
  result = tidy(result);
  return result === "" ? tidy(title) : result;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * ゲーム機の商品名から、色・エディションの初期値を作る。機種の語（機種マスターの名前など）を除いた残り。
 * 何も残らなければ空
 */
export function consoleColorEdition(title: string, words: (string | null | undefined)[]): string {
  let result = cleanWorkTitle(title);
  for (const word of words) {
    if (word) result = result.replace(new RegExp(escapeRegExp(word), "gi"), " ");
  }
  return tidy(result);
}

/** 候補の機種を、利用者の機種マスターの機種に対応づける。合わなければ null */
export function matchPlatform(
  platforms: Platform[],
  candidate: { platformName: string | null; rawPlatform: string | null },
): string | null {
  if (candidate.platformName) {
    const byName = platforms.find((p) => p.name === candidate.platformName);
    if (byName) return byName.id;
  }
  if (candidate.rawPlatform) {
    const raw = normalizeForSearch(candidate.rawPlatform);
    const byRaw = platforms.find(
      (p) => normalizeForSearch(p.name) === raw || normalizeForSearch(p.shortLabel) === raw,
    );
    if (byRaw) return byRaw.id;
  }
  return null;
}

/** 版の目印を分けた商品名。版の目印がなければ editionName は null */
export type SplitTitle = { title: string; editionName: string | null };

// 同じ種類の括弧どうしを組にする（【限定版(特典付き)】の中の丸括弧で切らない）
const BRACKETED = /【[^】]*】|《[^》]*》|[[［][^\]］]*[\]］]|[(（][^)）]*[)）]/g;
// 版の語。英語の語は前後が英数字でないときだけ。日本語の語は作品名にすき間なく続いていてもよい
// 前に付く言葉（期間限定版 の 期間）も一緒に分ける
const editionWord = (word: string) =>
  /[A-Za-z]/.test(word)
    ? `(?<![${ALNUM}])${EDITION_MODIFIERS.english}${bounded(word)}`
    : `${EDITION_MODIFIERS.japanese}${word}`;
// 括弧の外の版の語は、後ろが空白・区切り・括弧・末尾のときだけ（限定版の秘密 は作品名の一部）
const WORD_END = "(?=\\s|$|[-－―–~～〜/／|｜・:：,、。()（）【】\\[\\]［］《》])";
const OUTSIDE_WORDS = new RegExp(
  `(?:${EDITION_WORDS.filter((word) => !BUDGET_WORDS.includes(word))
    .map(editionWord)
    .join("|")})${WORD_END}`,
  "gi",
);
const TRADEMARK = "(?:®|™|[(（](?:R|TM)[)）])?";
// 廉価版のシリーズ名は末尾だけ（The Best of … は作品名）。前の機種名も版の名前に入れる
const OUTSIDE_BUDGET = new RegExp(
  `(?:(?<![${ALNUM}])(?:PlayStation${TRADEMARK} ?(?:Vita|Portable|[2-5])?|PSP|PS ?Vita|PS ?[1-5])${TRADEMARK} ?)?(?:${BUDGET_WORDS.map(editionWord).join("|")})[!！]?\\s*$`,
  "i",
);
// 版の目印を除いて中身がなくなった括弧や、囲みの記号（〜限定版〜）
const EMPTY_PAIR = /[(（【[［《]\s*[)）】\]］》]|([~～〜])\s+\1/g;
// 版の目印の両側にあった区切り（星降る丘 - 限定版 - Switch）。機種の語を除けるように1つ残す
const DOUBLED_SEPARATOR = /([-－―–/／|｜])\s+\1/g;
const EDGE_SEPARATORS = /^[\s\-－―–/／|｜・:：]+|[\s\-－―–/／|｜・:：]+$/g;

// 同じ版の名前は1つにして、空白でつなぐ
function joinNames(names: string[]): string | null {
  const unique = names.filter(
    (name, i) => names.findIndex((n) => normalizeForSearch(n) === normalizeForSearch(name)) === i,
  );
  return unique.length > 0 ? unique.join(" ") : null;
}

/** 版の目印（【初回限定版】、末尾の 限定版 など）を分ける。機種の語は残す。分けると空になるなら分けない */
export function splitEdition(title: string): SplitTitle {
  const names: string[] = [];
  const take = (text: string) => {
    names.push(tidy(text));
    return " ";
  };
  const rest = title
    .replace(BRACKETED, (bracketed: string) => {
      const label = editionLabel(bracketed.slice(1, -1));
      return label ? take(label) : bracketed;
    })
    .replace(OUTSIDE_WORDS, take)
    .replace(OUTSIDE_BUDGET, take);
  if (names.length === 0) return { title, editionName: null };
  const work = tidy(rest.replace(EMPTY_PAIR, " ").replace(DOUBLED_SEPARATOR, "$1")).replace(
    EDGE_SEPARATORS,
    "",
  );
  if (work === "") return { title, editionName: null };
  return { title: work, editionName: joinNames(names) };
}

/** 取得元の商品名を、作品のタイトルと版の名前に分ける。機種の語は除く */
export function splitProductTitle(title: string): SplitTitle {
  const first = splitEdition(title);
  // 機種の語を除いて初めて末尾に来る版の語もある（the Best -PS2）
  const second = splitEdition(cleanWorkTitle(first.title));
  const names = [first.editionName, second.editionName].filter((name) => name !== null);
  return { title: second.title, editionName: joinNames(names) };
}

/** 版の名前の比べるための形。通常版は、版の名前がないのと同じにする */
export function editionKey(name: string | null): string {
  const key = normalizeForSearch(name ?? "");
  return key === "通常版" ? "" : key;
}

/**
 * 同じ作品かを比べるための形：機種の語と版の目印を除き、かな・全角半角・空白をそろえる。
 * titleKey と違い、ほかの括弧の中（赤 と 緑 など）は区別する
 */
export function workKey(title: string): string {
  return normalizeForSearch(splitProductTitle(title).title);
}

// 比べるための形：機種の語・かっこ書き・版の語を除き、かなと全角半角をそろえ、記号を除く
export function titleKey(title: string): string {
  // 版の語は splitProductTitle が除いたものだけを除く。ここで別に除くと、作品名の一部まで消える
  const cleaned = splitProductTitle(title).title.replace(
    new RegExp(`${OPEN}[^\\)）】\\]］]*${CLOSE}`, "g"),
    " ",
  );
  return normalizeForSearch(cleaned).replace(/[・:：\-－―~〜!！?？'’"”.,、。/／]/g, "");
}

function bigrams(text: string): string[] {
  const result: string[] = [];
  for (let i = 0; i < text.length - 1; i++) result.push(text.slice(i, i + 2));
  return result;
}

/**
 * タイトルの似かた（0〜1）。比べる形で片方がもう片方を含めば1（短い方が3文字以上で、
 * 長い方の半分以上の長さのとき）。それ以外は2文字ずつの組の一致度（Dice 係数）
 */
export function titleSimilarity(a: string, b: string): number {
  const ka = titleKey(a);
  const kb = titleKey(b);
  if (ka === "" || kb === "") return 0;
  if (ka === kb) return 1;
  const [short, long] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
  if (short.length >= 3 && short.length * 2 >= long.length && long.includes(short)) return 1;
  const ga = bigrams(ka);
  const gb = bigrams(kb);
  if (ga.length === 0 || gb.length === 0) return 0;
  const rest = [...gb];
  let hits = 0;
  for (const g of ga) {
    const i = rest.indexOf(g);
    if (i >= 0) {
      hits++;
      rest.splice(i, 1);
    }
  }
  return (2 * hits) / (ga.length + gb.length);
}

const SIMILAR_MIN = 0.6;
const SIMILAR_MAX = 3;

export type RegistrationTarget =
  | {
      kind: "edition";
      editionId: string;
      workTitle: string;
      platformId: string;
      copies: number;
      wishlisted: boolean;
    }
  | { kind: "work"; workId: string; title: string; score: number }
  | { kind: "model"; modelId: string; platformId: string; units: number };

/**
 * 登録先の候補。ソフトは同じ JAN の版（購入予定にだけある版も）→ 似たタイトルの作品（3件まで）。
 * ゲーム機は同じ JAN の機種の情報。自動ではまとめず、画面で利用者が選ぶ
 */
export function registrationTargets(
  collection: Collection,
  input: { kind: "soft" | "console"; jan: string | null; title: string },
): RegistrationTarget[] {
  if (input.kind === "console") {
    if (!input.jan) return [];
    return collection.consoleModels
      .filter((m) => m.jan === input.jan)
      .map((m) => ({
        kind: "model",
        modelId: m.id,
        platformId: m.platformId,
        units: m.units.length,
      }));
  }

  const wishlist = new Set(collection.wishlistEditionIds);
  const sameEditions: RegistrationTarget[] = [];
  const worksWithSame = new Set<string>();
  if (input.jan) {
    for (const work of collection.works) {
      for (const edition of work.editions) {
        if (edition.jan !== input.jan) continue;
        worksWithSame.add(work.id);
        sameEditions.push({
          kind: "edition",
          editionId: edition.id,
          workTitle: work.title,
          platformId: edition.platformId,
          copies: edition.copies.length,
          wishlisted: wishlist.has(edition.id),
        });
      }
    }
  }

  const similar = collection.works
    .filter((w) => !worksWithSame.has(w.id))
    .map((w) => ({ work: w, score: titleSimilarity(input.title, w.title) }))
    .filter((s) => s.score >= SIMILAR_MIN)
    .sort((a, b) => b.score - a.score)
    .slice(0, SIMILAR_MAX)
    .map(({ work, score }): RegistrationTarget => ({
      kind: "work",
      workId: work.id,
      title: work.title,
      score,
    }));

  return [...sameEditions, ...similar];
}
