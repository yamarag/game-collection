import type { Candidate } from "../../relay/src/api-types";

/** E2E の偽の JAN。先頭の 2 は店内用の番号で、実在の商品と重ならない（チェックディジットは合う） */
export const E2E_JAN = "2000000000015";

/** 偽の中継役が E2E_JAN に返す候補 */
export const E2E_CANDIDATE: Candidate = {
  source: "rakuten",
  sourceRef: E2E_JAN,
  title: "E2E 星のかけら",
  rawTitle: "【E2E】E2E 星のかけら",
  platformName: "Nintendo Switch",
  rawPlatform: "Nintendo Switch",
  jan: E2E_JAN,
  imageUrl: null,
  itemUrl: null,
};
