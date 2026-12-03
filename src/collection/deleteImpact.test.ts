import { deleteImpact } from "./deleteImpact";
import { collection, work } from "./testHelpers";

test("deleteImpact：同じ版にほかの1本があれば copy", () => {
  const c = collection([work("w1", "A", [{ pf: "sw", copies: 2 }])]);
  expect(deleteImpact(c, "w1-e0-c0")).toBe("copy");
});

test("deleteImpact：購入予定に入っている版の最後の1本は copy", () => {
  const c = {
    ...collection([work("w1", "A", [{ pf: "sw", copies: 1 }])]),
    wishlistEditionIds: ["w1-e0"],
  };
  expect(deleteImpact(c, "w1-e0-c0")).toBe("copy");
});

test("deleteImpact：作品にほかの版があれば、版の最後の1本は edition", () => {
  const c = collection([
    work("w1", "A", [
      { pf: "sw", copies: 1 },
      { pf: "ps4", copies: 1 },
    ]),
  ]);
  expect(deleteImpact(c, "w1-e0-c0")).toBe("edition");
});

test("deleteImpact：作品の最後の1本は work", () => {
  const c = collection([work("w1", "A", [{ pf: "sw", copies: 1 }])]);
  expect(deleteImpact(c, "w1-e0-c0")).toBe("work");
});

test("deleteImpact：ない1本はエラー", () => {
  expect(() => deleteImpact(collection([]), "x")).toThrow("見つかりません");
});
