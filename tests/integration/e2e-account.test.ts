import { afterEach, expect, test } from "vitest";
import { createTestAccount, deleteTestAccount } from "../../e2e/support/account";
import { adminClient, publicClient, signedInClient } from "./helpers";

const created: string[] = [];
afterEach(async () => {
  for (const id of created.splice(0)) await deleteTestAccount(id).catch(() => {});
});

test("E2E のアカウントを見本データつきで作り、指定したものだけ消す", async () => {
  const a = await createTestAccount();
  created.push(a.userId);
  const b = await createTestAccount();
  created.push(b.userId);

  expect(a.email).toMatch(/^test-e2e-[0-9a-f-]+@example\.com$/);
  expect(a.password.startsWith("test-")).toBe(true);
  expect(a.password.length).toBeGreaterThanOrEqual(12);

  const client = await signedInClient(a.email, a.password);
  const works = await client.from("works").select("*", { count: "exact", head: true });
  expect(works.count).toBe(12);

  await deleteTestAccount(a.userId);
  const { error } = await publicClient.auth.signInWithPassword({
    email: a.email,
    password: a.password,
  });
  expect(error).not.toBeNull();

  // 消していない方は残っている
  const other = await signedInClient(b.email, b.password);
  const otherWorks = await other.from("works").select("*", { count: "exact", head: true });
  expect(otherWorks.count).toBe(12);
});

test("E2E のアカウントには、掃除の対象と分かる印（app_metadata.e2e）が付く", async () => {
  const a = await createTestAccount();
  created.push(a.userId);

  const { data, error } = await adminClient.auth.admin.getUserById(a.userId);
  expect(error).toBeNull();
  expect(data.user?.app_metadata.e2e).toBe(true);
});
