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
