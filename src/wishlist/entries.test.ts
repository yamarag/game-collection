import { collection, work } from "@/collection/testHelpers";
import type { Collection, Work } from "@/collection/types";
import { wishlistEntries, wishlistPlatformCounts } from "./entries";

function sample(): Collection {
  const a: Work = work("w1", "ゼルダの伝説", [
    { pf: "sw", copies: 1 },
    { pf: "ps4", copies: 0 },
  ]);
  const b = work("w2", "月の庭", [{ pf: "sw", copies: 0 }]);
  const withCover = { ...b, coverImageKey: "cover-w2" };
  a.editions[0].imageKey = "img-sw";
  const c = collection([a, withCover]);
  c.wishlist = [
    { id: "i1", editionId: "w1-e1", memo: "", createdAt: "2026-02-01T00:00:00Z" },
    { id: "i2", editionId: "w2-e0", memo: "安ければ", createdAt: "2026-03-01T00:00:00Z" },
    { id: "i3", editionId: "w1-e0", memo: "", createdAt: "2026-01-01T00:00:00Z" },
  ];
  return c;
}

test("追加日時の新しい順に並べ、版の画像がなければ作品の代表画像", () => {
  const entries = wishlistEntries(sample(), new Set());
  expect(entries.map((e) => e.item.id)).toEqual(["i2", "i1", "i3"]);
  expect(entries[0]).toMatchObject({ title: "月の庭", platformId: "sw", imageKey: "cover-w2" });
  expect(entries[2]).toMatchObject({ imageKey: "img-sw" });
  // 作品の代表画像も版の画像もない版は、ほかの版の画像（workImageKey）
  expect(entries[1]).toMatchObject({ imageKey: "img-sw" });
});

test("機種で絞り込み、その版を持っている本数を ownedCopies に入れる", () => {
  const entries = wishlistEntries(sample(), new Set(["sw"]));
  expect(entries.map((e) => [e.item.id, e.ownedCopies])).toEqual([
    ["i2", 0],
    ["i3", 1],
  ]);
});

test("消えた版を指す購入予定は出さない", () => {
  const c = sample();
  c.wishlist!.push({ id: "gone", editionId: "nope", memo: "", createdAt: "2026-04-01T00:00:00Z" });
  expect(wishlistEntries(c, new Set()).map((e) => e.item.id)).not.toContain("gone");
});

test("wishlistPlatformCounts は機種ごとの件数", () => {
  expect(wishlistPlatformCounts(sample())).toEqual(
    new Map([
      ["sw", 2],
      ["ps4", 1],
    ]),
  );
});
