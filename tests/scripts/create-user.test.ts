import { expect, test } from "vitest";
import { isDuplicateEmailError } from "../../scripts/create-user";

test("email_exists は重複として扱う", () => {
  expect(isDuplicateEmailError({ code: "email_exists", status: 422 })).toBe(true);
  expect(isDuplicateEmailError({ code: "user_already_exists", status: 422 })).toBe(true);
});

test("weak_password の 422 は重複として扱わない", () => {
  expect(isDuplicateEmailError({ code: "weak_password", status: 422 })).toBe(false);
});

test("code がないときだけ 422 を重複とみなす", () => {
  expect(isDuplicateEmailError({ status: 422 })).toBe(true);
  expect(isDuplicateEmailError({ status: 500 })).toBe(false);
});
