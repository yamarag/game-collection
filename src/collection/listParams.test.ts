import { describe, expect, test } from "vitest";
import { emptyFilters } from "./filters";
import { parseListParams, toListParams } from "./listParams";

const platforms = new Set(["sw", "ps4"]);

describe("listParams", () => {
  test("壊れた値は無視する", () => {
    const { filters, sort } = parseListParams(
      new URLSearchParams("platform=gone,sw&cond=9,4&sort=xyz&kind=car"),
      new Set(["sw"]),
    );
    expect([...filters.platform]).toEqual(["sw"]);
    expect([...filters.condition]).toEqual([4]);
    expect(filters.kind.size).toBe(0);
    expect(sort).toBe("title");
  });

  test("空の条件は書かず、title 順は sort を書かない", () => {
    expect(toListParams(emptyFilters(), "title").toString()).toBe("");
  });

  test("newest のときだけ sort を書く", () => {
    expect(toListParams(emptyFilters(), "newest").get("sort")).toBe("newest");
  });

  test("toListParams と parseListParams は往復で同じになる", () => {
    const filters = {
      kind: new Set(["soft" as const]),
      platform: new Set(["sw", "ps4"]),
      condition: new Set([5 as const, 2 as const]),
      format: new Set(["package" as const]),
      extras: new Set(["box" as const, "manual" as const]),
      q: "ドラゴン クエスト",
    };
    const params = toListParams(filters, "newest");
    expect(params.get("platform")).toBe("sw,ps4");
    expect(params.get("cond")).toBe("5,2");
    const parsed = parseListParams(new URLSearchParams(params.toString()), platforms);
    expect(parsed.filters).toEqual(filters);
    expect(parsed.sort).toBe("newest");
  });
});
