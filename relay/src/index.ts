import { createApp } from "./app";
import { createDailyDeps, createDeps } from "./deps";
import type { RelayEnv } from "./env";
import { runDaily } from "./scheduled";

export default {
  fetch(request, env, ctx) {
    return createApp(createDeps(env)).fetch(request, env, ctx);
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runDaily(createDailyDeps(env, new Date(controller.scheduledTime))));
  },
} satisfies ExportedHandler<RelayEnv>;
