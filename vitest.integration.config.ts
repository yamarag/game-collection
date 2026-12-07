import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    passWithNoTests: true,
    // ファイルを1つずつ走らせる。バックアップの結合テストは全利用者の表を読むので、ほかのファイルが
    // 同時に行を足すと「参照が合わない行」で落ちることがある
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
