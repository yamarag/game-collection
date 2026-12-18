// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  cleanupBeforeE2E,
  cleanupStaleE2EAccounts,
  isStaleE2EAccount,
  STALE_AFTER_MS,
  type CleanupAdmin,
} from "../../e2e/support/cleanup";

// P8-3 で、見本データを入れる側の「手元でなければ止める」（seed-sample の assertLocalSupabase）に
// 確認用の Supabase を通す例外が入っても、掃除は止まることを確かめるため、その判定を「何でも通す」にしておく
vi.mock("../../scripts/seed-sample", () => ({ assertLocalSupabase: () => {} }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const LOCAL = "http://127.0.0.1:54321";
const NOW = new Date("2026-12-18T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const UUID = "0b5f3c2e-8d4a-4f1b-9c6d-2e7a8b9c0d1e";
const E2E_EMAIL = `test-e2e-${UUID}@example.com`;

type FakeUser = {
  id: string;
  email?: string;
  created_at: string;
  app_metadata?: Record<string, unknown>;
};

const stale = (over: Partial<FakeUser> = {}): FakeUser => ({
  id: "u1",
  email: E2E_EMAIL,
  created_at: ago(25 * HOUR),
  app_metadata: { provider: "email", e2e: true },
  ...over,
});

describe("isStaleE2EAccount", () => {
  test("形・印・24時間がそろえば対象", () => {
    expect(STALE_AFTER_MS).toBe(24 * HOUR);
    expect(isStaleE2EAccount(stale(), NOW)).toBe(true);
  });

  test("ちょうど24時間たったものは対象、23時間59分は対象でない", () => {
    expect(isStaleE2EAccount(stale({ created_at: ago(24 * HOUR) }), NOW)).toBe(true);
    expect(isStaleE2EAccount(stale({ created_at: ago(24 * HOUR - 60_000) }), NOW)).toBe(false);
  });

  test.each([
    ["印がない", { app_metadata: { provider: "email" } }],
    ["app_metadata がない", { app_metadata: undefined }],
    ["印が文字列", { app_metadata: { e2e: "true" } }],
    ["印が false", { app_metadata: { e2e: false } }],
  ])("%s ものは消さない", (_, over) => {
    expect(isStaleE2EAccount(stale(over), NOW)).toBe(false);
  });

  test.each([
    ["持ち主のアカウント", "me@example.com"],
    ["結合テストのアカウント", `test-${UUID}@example.com`],
    ["ドメインが違う", `test-e2e-${UUID}@gmail.com`],
    ["大文字", `TEST-E2E-${UUID.toUpperCase()}@EXAMPLE.COM`],
    ["UUID でない", "test-e2e-mine@example.com"],
    ["前に続きがある", `xtest-e2e-${UUID}@example.com`],
    ["後ろに続きがある", `test-e2e-${UUID}@example.com.evil`],
    ["改行のあとに続きがある", `test-e2e-${UUID}@example.com\nme@example.com`],
    ["UUID の版が4でない", "test-e2e-0b5f3c2e-8d4a-1f1b-9c6d-2e7a8b9c0d1e@example.com"],
    ["メールがない", undefined],
  ])("メールの形が違う（%s）ものは、印があって古くても消さない", (_, email) => {
    expect(isStaleE2EAccount(stale({ email }), NOW)).toBe(false);
  });

  test.each([
    ["読めない", "not-a-date"],
    ["空", ""],
    ["未来", new Date(NOW.getTime() + 25 * HOUR).toISOString()],
  ])("作られた時刻が%sものは消さない", (_, created_at) => {
    expect(isStaleE2EAccount(stale({ created_at }), NOW)).toBe(false);
  });
});

type DeleteError = { message: string; code?: string; status?: number };

function fakeAdmin(users: FakeUser[], failIds: string[] = [], failWith?: DeleteError) {
  const deleted: string[] = [];
  const pages: number[] = [];
  const admin = {
    listUsers: vi.fn(async (params?: { page?: number; perPage?: number }) => {
      const page = params?.page ?? 1;
      const perPage = params?.perPage ?? 50;
      pages.push(page);
      const slice = users.slice((page - 1) * perPage, page * perPage);
      return { data: { users: slice, aud: "authenticated" }, error: null };
    }),
    deleteUser: vi.fn(async (id: string) => {
      if (failIds.includes(id)) {
        return { data: { user: null }, error: failWith ?? { message: "boom" } };
      }
      deleted.push(id);
      return { data: { user: null }, error: null };
    }),
  };
  return { admin: admin as unknown as CleanupAdmin, raw: admin, deleted, pages };
}

describe("cleanupStaleE2EAccounts", () => {
  test("一覧を全ページ読み、対象だけを消す", async () => {
    // 1000件を超えるときも、2ページ目まで見る
    const filler = Array.from({ length: 1000 }, (_, i) => ({
      id: `other-${i}`,
      email: `someone-${i}@example.com`,
      created_at: ago(100 * HOUR),
    }));
    const users = [
      stale({ id: "old-1" }),
      ...filler,
      stale({ id: "recent", created_at: ago(HOUR) }),
      stale({ id: "unmarked", app_metadata: {} }),
      stale({ id: "old-2" }),
    ];
    const { admin, deleted, pages } = fakeAdmin(users);
    const createAdmin = vi.fn(() => admin);

    const result = await cleanupStaleE2EAccounts({
      url: LOCAL,
      secretKey: "test-sk",
      now: NOW,
      createAdmin,
    });

    expect(result).toEqual({ status: "done", deleted: 2 });
    expect(deleted).toEqual(["old-1", "old-2"]);
    expect(pages).toEqual([1, 2]);
    expect(createAdmin).toHaveBeenCalledWith(LOCAL, "test-sk");
  });

  test("一覧を読み終えてから消す（消しながら読むと、ページがずれて読み落とす）", async () => {
    const order: string[] = [];
    const { admin, raw } = fakeAdmin([stale({ id: "a" }), stale({ id: "b" })]);
    raw.listUsers.mockImplementation(async () => {
      order.push("list");
      return { data: { users: [stale({ id: "a" }), stale({ id: "b" })], aud: "" }, error: null };
    });
    raw.deleteUser.mockImplementation(async (id: string) => {
      order.push(`delete ${id}`);
      return { data: { user: null }, error: null };
    });
    await cleanupStaleE2EAccounts({
      url: LOCAL,
      secretKey: "test-sk",
      now: NOW,
      createAdmin: () => admin,
    });
    expect(order).toEqual(["list", "delete a", "delete b"]);
  });

  test("1件消せなくても残りを消し、そのあとで失敗を伝える", async () => {
    const { admin, deleted } = fakeAdmin(
      [stale({ id: "a" }), stale({ id: "b" }), stale({ id: "c" })],
      ["b"],
    );
    await expect(
      cleanupStaleE2EAccounts({
        url: LOCAL,
        secretKey: "test-sk",
        now: NOW,
        createAdmin: () => admin,
      }),
    ).rejects.toThrow("3件のうち1件を消せませんでした: boom");
    expect(deleted).toEqual(["a", "c"]);
  });

  test("ほかの実行が先に消していた（user_not_found）ものは、失敗に数えない", async () => {
    // 2つの worktree で同時に E2E を始めると、同じアカウントを両方が消しにいく
    const { admin, deleted } = fakeAdmin([stale({ id: "a" }), stale({ id: "b" })], ["a"], {
      message: "User not found",
      code: "user_not_found",
      status: 404,
    });
    await expect(
      cleanupStaleE2EAccounts({
        url: LOCAL,
        secretKey: "test-sk",
        now: NOW,
        createAdmin: () => admin,
      }),
    ).resolves.toEqual({ status: "done", deleted: 1 });
    expect(deleted).toEqual(["b"]);
  });

  test("ページの間で一覧がずれ、同じアカウントが2回出ても、1回だけ消す", async () => {
    const { admin, raw, deleted } = fakeAdmin([]);
    const full = Array.from({ length: 1000 }, (_, i) => stale({ id: `u${i}` }));
    raw.listUsers.mockImplementation(async (params?: { page?: number }) => {
      // 1ページ目の最後のアカウントが、2ページ目の先頭にもう一度出る
      const users = params?.page === 1 ? full : [full[999]];
      return { data: { users, aud: "" }, error: null };
    });
    const result = await cleanupStaleE2EAccounts({
      url: LOCAL,
      secretKey: "test-sk",
      now: NOW,
      createAdmin: () => admin,
    });
    expect(result).toEqual({ status: "done", deleted: 1000 });
    expect(deleted.filter((id) => id === "u999")).toHaveLength(1);
  });

  test("一覧を読めなければ、何も消さずに止める", async () => {
    const { admin, raw } = fakeAdmin([stale()]);
    raw.listUsers.mockResolvedValue({ data: { users: [] }, error: { message: "nope" } } as never);
    await expect(
      cleanupStaleE2EAccounts({
        url: LOCAL,
        secretKey: "test-sk",
        now: NOW,
        createAdmin: () => admin,
      }),
    ).rejects.toThrow("アカウントの一覧を読めませんでした: nope");
    expect(raw.deleteUser).not.toHaveBeenCalled();
  });

  test.each(["http://localhost:54321", "http://127.0.0.1:54321", "http://[::1]:54321"])(
    "手元の Supabase（%s）なら掃除する",
    async (url) => {
      const { admin } = fakeAdmin([]);
      const result = await cleanupStaleE2EAccounts({
        url,
        secretKey: "test-sk",
        now: NOW,
        createAdmin: () => admin,
      });
      expect(result).toEqual({ status: "done", deleted: 0 });
    },
  );

  // P8-3 では、リリース時の E2E が確認用の Supabase を使う。そちらに向けても消さない
  test.each([
    "https://abcdefghijklmnop.supabase.co",
    "https://staging.example.com",
    "http://localhost.example.com:54321",
    "http://127.0.0.1.nip.io:54321",
    "not-a-url",
    "",
  ])("手元でない Supabase（%s）には、一度も通信せずに止まる", async (url) => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    const createAdmin = vi.fn(() => fakeAdmin([stale()]).admin);

    // 偽のクライアントでも、本物のクライアント（既定）でも、通信しない
    await expect(
      cleanupStaleE2EAccounts({ url, secretKey: "test-sk", now: NOW, createAdmin }),
    ).resolves.toEqual({ status: "not-local" });
    await expect(cleanupStaleE2EAccounts({ url, secretKey: "test-sk", now: NOW })).resolves.toEqual(
      { status: "not-local" },
    );
    expect(createAdmin).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("cleanupBeforeE2E", () => {
  // 今の時刻で掃除するので、時計を NOW に合わせる
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const logger = () => ({ log: vi.fn(), warn: vi.fn() });

  test("消したら件数を出す", async () => {
    const { admin } = fakeAdmin([stale({ id: "a" })]);
    const log = logger();
    await cleanupBeforeE2E({ url: LOCAL, secretKey: "test-sk" }, log, () => admin);
    expect(log.log).toHaveBeenCalledWith("残っていた E2E のアカウントを1件消しました");
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("消すものがなければ何も出さない", async () => {
    const { admin } = fakeAdmin([]);
    const log = logger();
    await cleanupBeforeE2E({ url: LOCAL, secretKey: "test-sk" }, log, () => admin);
    expect(log.log).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("失敗しても E2E を止めず、警告を出すだけ", async () => {
    const { admin } = fakeAdmin([stale({ id: "a" })], ["a"]);
    const log = logger();
    await expect(
      cleanupBeforeE2E({ url: LOCAL, secretKey: "test-sk" }, log, () => admin),
    ).resolves.toBeUndefined();
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("残っていた E2E のアカウントを掃除できませんでした"),
    );
  });

  test("手元でなければ（P8-3 の確認用など）何もせず、何も出さない", async () => {
    const createAdmin = vi.fn(() => fakeAdmin([stale()]).admin);
    const log = logger();
    await cleanupBeforeE2E(
      { url: "https://abcdefghijklmnop.supabase.co", secretKey: "test-sk" },
      log,
      createAdmin,
    );
    expect(createAdmin).not.toHaveBeenCalled();
    expect(log.log).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });
});
