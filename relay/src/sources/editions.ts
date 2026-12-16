// 版の目印とみなす語の一覧（イシュー #77）。中継役（括弧を残すか）と画面（作品名と版の名前に分ける、
// タイトルを比べる）の両方が使うので、ここだけで直す。Workers 専用の API は使わない。
// 「ディフィニティブ・エディション」のように正式な作品名の一部になりやすい語は入れない
const WORDS = [
  "初回生産限定版",
  "完全生産限定版",
  "初回限定版",
  "数量限定版",
  "限定版",
  "通常版",
  "特装版",
  "豪華版",
  "同梱版",
  "廉価版",
  "新価格版",
  "ベスト版",
  "コレクターズエディション",
  "コレクターズ・エディション",
  "デラックスエディション",
  "デラックス・エディション",
  "リミテッドエディション",
  "リミテッド・エディション",
  "Collector's Edition",
  "Collector’s Edition",
  "Collectors Edition",
  "Deluxe Edition",
  "Limited Edition",
];

/** 廉価版のシリーズ名。作品名の途中にもある言い方なので、末尾にあるときだけ版の目印とみなす */
export const BUDGET_WORDS: readonly string[] = ["the Best", "Best Price"];

/** 版の語のすべて。長い語から照合できるように、長い順に並べてある */
export const EDITION_WORDS: readonly string[] = [...WORDS, ...BUDGET_WORDS].sort(
  (a, b) => b.length - a.length,
);

/**
 * 版の語のすぐ前に続けて書かれ、一緒に版の名前になる言葉（期間限定版、10周年記念限定版、
 * Digital Deluxe Edition）。これを知らないと、語の途中で切れて作品名に切れ端が残る。正規表現の文字列
 */
export const EDITION_MODIFIERS = {
  japanese:
    "(?:完全|期間|数量|受注|生産|初回|先行|予約|店舗|特別|豪華|超|記念|限定|[0-9０-９]+周年|プレミアム|スペシャル|アルティメット|アニバーサリー|デジタル)*",
  english: "(?:(?:Digital|Premium|Ultimate)\\s+)*",
};
