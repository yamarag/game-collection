import { createApp } from "./app";
import { createDeps } from "./deps";
import type { RelayEnv } from "./env";

export default {
  fetch(request, env, ctx) {
    return createApp(createDeps(env)).fetch(request, env, ctx);
  },
  async scheduled() {
    // Task 8 で毎日の定期実行を入れる
  },
} satisfies ExportedHandler<RelayEnv>;
