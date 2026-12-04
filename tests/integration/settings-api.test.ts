import { afterEach, expect, test } from "vitest";
import { createUser } from "../../scripts/create-user";
import { createSettingsApi } from "../../src/settings/api";
import { createUserTracker, secretKey, signedInClient, uniqueEmail, url } from "./helpers";

const password = "correct-horse-battery";
const users = createUserTracker();
afterEach(() => users.cleanup());

async function setup() {
  const email = uniqueEmail();
  const { userId } = await createUser({ url, secretKey, email, password });
  users.track(userId);
  const client = await signedInClient(email, password);
  return { client, api: createSettingsApi(client), userId };
}

async function platformNames(client: Awaited<ReturnType<typeof setup>>["client"]) {
  const { data } = await client.from("platforms").select("id, name").order("sort_order");
  return data as { id: string; name: string }[];
}

test("user_settings の行がなければ初期の順を返し、保存すると行ができる", async () => {
  const { client, api } = await setup();
  await client
    .from("user_settings")
    .delete()
    .neq("owner_id", "00000000-0000-0000-0000-000000000000");
  expect(await api.fetchSourcePriority()).toEqual(["rakuten", "yahoo", "igdb"]);
  await api.saveSourcePriority(["igdb", "yahoo", "rakuten"]);
  const { data } = await client.from("user_settings").select("source_priority");
  expect(data).toEqual([{ source_priority: ["igdb", "yahoo", "rakuten"] }]);
});

test("行があれば保存で上書きし、読むと保存した順", async () => {
  const { api } = await setup();
  await api.saveSourcePriority(["yahoo", "rakuten", "igdb"]);
  await api.saveSourcePriority(["yahoo", "igdb", "rakuten"]);
  expect(await api.fetchSourcePriority()).toEqual(["yahoo", "igdb", "rakuten"]);
});

test("追加した機種を編集でき、同じ名前は一意制約のエラーの文になる", async () => {
  const { client, api } = await setup();
  const id = await api.addPlatform({ name: " メガCD ", shortLabel: "MCD", color: "magenta" }, 31);
  await api.updatePlatform(id, { name: "メガCD（セガ）", shortLabel: "MCD", color: "violet" });
  const { data } = await client
    .from("platforms")
    .select("name, short_label, color, sort_order")
    .eq("id", id)
    .single();
  expect(data).toEqual({
    name: "メガCD（セガ）",
    short_label: "MCD",
    color: "violet",
    sort_order: 31,
  });
  await expect(
    api.addPlatform({ name: "PSP", shortLabel: "PSP", color: "blue" }, 32),
  ).rejects.toThrow("同じ名前の機種がすでにあります");
  await expect(
    api.updatePlatform(id, { name: "PSP", shortLabel: "PSP", color: "blue" }),
  ).rejects.toThrow("同じ名前の機種がすでにあります");
});

test("reorderPlatforms で全機種の順が変わり、足りない ID は失敗して順が変わらない", async () => {
  const { client, api } = await setup();
  const before = await platformNames(client);
  const reversed = [...before].reverse();
  await api.reorderPlatforms(reversed.map((p) => p.id));
  expect((await platformNames(client)).map((p) => p.name)).toEqual(reversed.map((p) => p.name));
  await expect(api.reorderPlatforms(before.slice(1).map((p) => p.id))).rejects.toThrow(
    "読み込み直してください",
  );
  expect((await platformNames(client)).map((p) => p.name)).toEqual(reversed.map((p) => p.name));
});

test("他のアカウントの user_settings と機種は変わらない", async () => {
  const a = await setup();
  const b = await setup();
  const bBefore = await platformNames(b.client);
  await a.api.saveSourcePriority(["igdb", "rakuten", "yahoo"]);
  await a.api.reorderPlatforms((await platformNames(a.client)).reverse().map((p) => p.id));
  expect(await b.api.fetchSourcePriority()).toEqual(["rakuten", "yahoo", "igdb"]);
  expect(await platformNames(b.client)).toEqual(bBefore);
});
