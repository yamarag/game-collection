import { expect, test } from "vitest";
import { publicClient, uniqueEmail } from "./helpers";

test("公開用キーで新規登録しようとしても拒否される", async () => {
  const { data, error } = await publicClient.auth.signUp({
    email: uniqueEmail(),
    password: "long-enough-pass",
  });
  expect(error?.code).toBe("signup_disabled");
  expect(data.user).toBeNull();
});
