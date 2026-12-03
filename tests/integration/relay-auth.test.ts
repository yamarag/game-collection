import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { verifyUser } from "../../relay/src/auth";
import {
  adminClient,
  createUserTracker,
  publishableKey,
  signedInClient,
  uniqueEmail,
  url,
} from "./helpers";

// 中継役のログイン確認を、手元の Supabase が発行した本物のトークンで確かめる
const users = createUserTracker();
const password = "Relay-auth-test-password-1";
let userId: string;
let client: SupabaseClient;
let token: string;

const opts = () => ({ supabaseUrl: url, publishableKey, fetch: globalThis.fetch });

beforeEach(async () => {
  const email = uniqueEmail();
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  users.track(userId);
  client = await signedInClient(email, password);
  const { data: session } = await client.auth.getSession();
  token = session.session!.access_token;
});

afterEach(() => users.cleanup());

test("ログイン中のトークンは利用者の id になる", async () => {
  expect(await verifyUser(token, opts())).toEqual({ id: userId });
});

test("ログアウトした後のトークンは null", async () => {
  await client.auth.signOut();
  expect(await verifyUser(token, opts())).toBeNull();
});

test("でたらめな文字列と公開用キーそのものは null", async () => {
  expect(await verifyUser("not-a-token", opts())).toBeNull();
  expect(await verifyUser(publishableKey, opts())).toBeNull();
});
