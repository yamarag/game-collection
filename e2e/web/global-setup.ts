import { startFakeRelay } from "../support/fake-relay";
import { readLocalSupabase, relayPort } from "../support/local-supabase";

// 偽の中継役を立て、終わったら止める（Playwright は戻り値の関数を最後に呼ぶ）
export default async function globalSetup() {
  readLocalSupabase();
  const relay = await startFakeRelay({ port: relayPort() });
  return () => relay.close();
}
