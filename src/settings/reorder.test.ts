import { moveItem } from "./reorder";

test("moveItem は前から後ろへ・後ろから前へ動かす", () => {
  expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
});

test("moveItem は範囲外なら並びを変えず、元の配列も変えない", () => {
  const items = ["a", "b", "c"];
  expect(moveItem(items, -1, 1)).toEqual(["a", "b", "c"]);
  expect(moveItem(items, 0, 3)).toEqual(["a", "b", "c"]);
  expect(moveItem(items, 1, 1)).toEqual(["a", "b", "c"]);
  const moved = moveItem(items, 0, 1);
  expect(moved).not.toBe(items);
  expect(items).toEqual(["a", "b", "c"]);
});
