import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "dist-e2e",
      "dist-e2e-desktop",
      "e2e/.output",
      "src-tauri/target",
      ".superpowers",
      ".claude/worktrees",
      "node_modules",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    // ルーターは遷移を使わない設定にそろえる（イシュー #16）。直接使ってよいのは下の2つのファイルだけ
    files: ["src/**"],
    ignores: ["src/lib/router.tsx", "src/test/TestRouter.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-router",
              // どれも、渡さなければ遷移を使う（ルーターを作る部品・関数をすべて止める）
              importNames: [
                "BrowserRouter",
                "MemoryRouter",
                "HashRouter",
                "unstable_HistoryRouter",
                "Router",
                "RouterProvider",
                "createBrowserRouter",
                "createMemoryRouter",
                "createHashRouter",
                "createRoutesStub",
              ],
              message:
                "アプリは src/lib/router.tsx の AppRouter、テストは src/test/TestRouter.tsx を使う（#16）",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/ui/**"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    // Playwright の fixture の use() は React のフックではない
    files: ["e2e/**"],
    languageOptions: { globals: globals.node },
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
);
