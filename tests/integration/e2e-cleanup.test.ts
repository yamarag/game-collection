import { randomUUID } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import { createTestAccount } from "../../e2e/support/account";
import { cleanupStaleE2EAccounts, type CleanupAdmin } from "../../e2e/support/cleanup";
import { createUser } from "../../scripts/create-user";
import { adminClient, secretKey, url } from "./helpers";

const created: string[] = [];
const tracker = { track: (id: string) => created.push(id) };
afterEach(async () => {
  // 掃除で消えたものはもうないので、1件ずつ消して失敗は無視する
  for (const id of created.splice(0)) await adminClient.auth.admin.deleteUser(id).catch(() => {});
});

/**
 * 本物の管理用クライアント。ただし一覧は、このテストで作ったアカウントだけに絞る。
 * 手元の Supabase はほかの worktree と共有しているので、時計を進めて掃除すると、
 * ほかで実行中の E2E のアカウントまで消してしまうため
 */
function onlyThese(ids: string[]): () => CleanupAdmin {
  const admin = adminClient.auth.admin;
  return () =>
    ({
      listUsers: async (params?: { page?: number; perPage?: number }) => {
        const res = await admin.listUsers(params);
        if (res.error) return res;
        return {
          ...res,
          data: { ...res.data, users: res.data.users.filter((u) => ids.includes(u.id)) },
        };
      },
      deleteUser: (id: string) => admin.deleteUser(id),
    }) as CleanupAdmin;
}

async function exists(id: string): Promise<boolean> {
  const { data } = await adminClient.auth.admin.getUserById(id);
  return !!data.user;
}

async function countWorks(ownerId: string): Promise<number> {
  const { count, error } = await adminClient
    .from("works")
    .select("*", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

test("印つきの E2E のアカウントだけを、24時間たってから見本データごと消す", async () => {
  const e2e = await createTestAccount();
  tracker.track(e2e.userId);
  // 形は同じでも印のないもの（手で作った想定）と、結合テストと同じ形のもの
  const unmarked = await createUser({
    url,
    secretKey,
    email: `test-e2e-${randomUUID()}@example.com`,
    password: `test-${randomUUID()}`,
  });
  tracker.track(unmarked.userId);
  const other = await createUser({
    url,
    secretKey,
    email: `test-${randomUUID()}@example.com`,
    password: `test-${randomUUID()}`,
  });
  tracker.track(other.userId);
  const ids = [e2e.userId, unmarked.userId, other.userId];
  expect(await countWorks(e2e.userId)).toBe(12);

  // 今の時刻では、作ったばかりなので何も消えない
  const now = await cleanupStaleE2EAccounts({ url, secretKey, createAdmin: onlyThese(ids) });
  expect(now).toEqual({ status: "done", deleted: 0 });
  expect(await exists(e2e.userId)).toBe(true);

  // 25時間後なら、印つきだけが消える
  const later = await cleanupStaleE2EAccounts({
    url,
    secretKey,
    now: new Date(Date.now() + 25 * 60 * 60 * 1000),
    createAdmin: onlyThese(ids),
  });
  expect(later).toEqual({ status: "done", deleted: 1 });
  expect(await exists(e2e.userId)).toBe(false);
  expect(await countWorks(e2e.userId)).toBe(0);
  expect(await exists(unmarked.userId)).toBe(true);
  expect(await exists(other.userId)).toBe(true);
});
