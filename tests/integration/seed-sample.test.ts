import { afterEach, expect, test } from "vitest";
import { createUser } from "../../scripts/create-user";
import { seedSample } from "../../scripts/seed-sample";
import { createUserTracker, secretKey, signedInClient, uniqueEmail, url } from "./helpers";

const users = createUserTracker();
afterEach(() => users.cleanup());

test("見本データを入れ、2回目は断る", async () => {
  const email = uniqueEmail();
  const password = "correct-horse-battery";
  const { userId } = await createUser({ url, secretKey, email, password });
  users.track(userId);

  const result = await seedSample({ url, secretKey, email });
  expect(result).toEqual({ works: 12, consoleModels: 3 });

  const client = await signedInClient(email, password);
  const count = async (table: string) => {
    const { count: n, error } = await client
      .from(table)
      .select("*", { count: "exact", head: true });
    expect(error).toBeNull();
    return n;
  };
  expect(await count("works")).toBe(12);
  expect(await count("console_models")).toBe(3);
  expect(await count("console_units")).toBe(3);
  expect(await count("wishlist_items")).toBe(1);

  const wishlisted = await client.from("wishlist_items").select("edition_id").single();
  const copies = await client
    .from("copies")
    .select("id")
    .eq("edition_id", wishlisted.data!.edition_id);
  expect(copies.data).toEqual([]);

  await expect(seedSample({ url, secretKey, email })).rejects.toThrow(
    "すでにデータがあるので入れません",
  );
  expect(await count("works")).toBe(12);
});
