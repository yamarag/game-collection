import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// テスト用の偽の設定値。本物のキーは使わない
const testBindings = {
  SUPABASE_URL: "https://supabase.test",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SECRET_KEY: "test-secret-key",
  // 32バイトを base64 にしたもの（中身はすべて 7）
  BACKUP_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Array(32).fill(7))),
  IMAGE_SIGNING_KEY: "test-image-signing-key",
};

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: testBindings,
        // テストから外部へは通信させない。取得元・DNS・Supabase は偽の fetch を渡す
        outboundService: (request: Request) => {
          throw new Error(`テストで外部へ通信しようとしました: ${request.url}`);
        },
      },
    }),
  ],
  test: { globals: true, include: ["test/**/*.test.ts"] },
});
