import { describe, expect, test } from "vitest";
import { normalizeForSearch } from "./search";

describe("normalizeForSearch", () => {
  test.each([
    ["ﾄﾞﾗｺﾞﾝ", "ドラゴン"],
    ["ＦＦ", "ff"],
    ["どらごん", "ドラゴン"],
    ["ドラゴン クエスト", "ドラゴンクエスト"],
  ])("%s で %s が見つかる", (q, title) => {
    expect(normalizeForSearch(title)).toContain(normalizeForSearch(q));
  });

  test("空白だけは空文字になる", () => {
    expect(normalizeForSearch(" 　 ")).toBe("");
  });
});
