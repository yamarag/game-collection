# URL に状態を持つ画面の作り方 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ルーターを遷移を使わない設定にそろえ、すばやく続けて操作しても前の操作が URL から消えないようにする（イシュー #16）

**Architecture:** 設定は `src/lib/router.tsx` の1か所に置き、アプリの `BrowserRouter` とテスト用の `TestRouter` がそこから作る。画面は `useSearchParams()` をそのまま読み書きし、一覧の `useRef` の対処は消す。ルーターを直接使うのは ESLint で2つのファイルだけにする。

**Tech Stack:** React 19、react-router 8.5.3、Vitest＋Testing Library、Playwright、ESLint（flat config）

**Spec:** `docs/superpowers/specs/2026-12-18-game-collection-url-state-design.md`

## Global Constraints

- ルーターの設定は `useTransitions: false`
- `react-router` の `BrowserRouter`・`MemoryRouter`・`HashRouter` を import してよいのは `src/lib/router.tsx` と `src/test/TestRouter.tsx` だけ
- 文字を打つ欄（一覧の検索欄、検索画面の欄）は、画面の state でも文字を持つ今の作りのまま
- テストは `mise exec -- bun run test --run`（`bun test` は使わない）
- 手元の Supabase で `supabase db reset` はしない。E2E は `E2E_WEB_PORT`・`E2E_RELAY_PORT` をほかの worktree と変える
- 途中でプルリクエストを作らない

## Review Focus

- 戻る・進む（ブラウザの履歴）で一覧の条件が戻ること：遷移をやめても変わらないこと。戻る・進むを試すテストは今はない（最終レビューで、コードを読んで変わらないことを確かめた）
- 一覧から詳細へ進み、「戻る」で条件つきの一覧に戻ること（`location.state`）：WorkPage・ConsolePage の今のテスト
- 一覧の検索欄・検索画面の欄で、続けて打った文字が欠けないこと：Task 3 のテストと Task 4 の E2E
- 自動ログアウトでログイン画面へ移ること（`navigate` の描き直し）：useIdleLogout・RequireAuth の今のテスト

---

### Task 1: ルーターの設定と、購入予定のすばやい操作

**Files:**
- Create: `src/lib/router.tsx`、`src/test/TestRouter.tsx`、`src/test/rapid.ts`
- Modify: `src/App.tsx`、`src/routes/WishlistPage.test.tsx`

**Interfaces:**
- Produces:
  - `src/lib/router.tsx`：`export const routerOptions = { useTransitions: false } as const`、`export function AppRouter({ children }: { children: ReactNode })`（`<BrowserRouter {...routerOptions}>`）。#16 と設計書を指すコメントを付ける
  - `src/test/TestRouter.tsx`：`export function TestRouter(props: Omit<MemoryRouterProps, "useTransitions">)`（`<MemoryRouter {...props} {...routerOptions} />`）
  - `src/test/rapid.ts`：`export async function rapidly(actions: Array<() => void>): Promise<void>`。`IS_REACT_ACT_ENVIRONMENT` を false にして（finally で true に戻す）、操作を act で包まずに順に呼び、操作の間に `await Promise.resolve()` を1回挟む。人の操作は別々の処理なので、それより間の短い、厳しめの条件。`export function typeNative(input: HTMLInputElement, value: string): void`（ネイティブの value の setter で値を入れて `input` イベントを送る。Testing Library の `fireEvent` は act で包むので使わない）

- [ ] **Step 1: 落ちるテストを書く**（`WishlistPage.test.tsx`。今の `MemoryRouter` のまま）

`test("機種をすばやく続けて選んでも、前に選んだ機種が消えない")`：見本に購入予定を3機種（sw・ps4・steam）ぶん入れて開き、`rapidly([() => Switch のボタン.click(), () => PS4 のボタン.click()])`。`waitFor` で URL が `/wishlist?platform=sw,ps4`、両方のボタンが `aria-pressed="true"`。

- [ ] **Step 2: 落ちるのを確かめる**

Run: `mise exec -- bun run test --run src/routes/WishlistPage.test.tsx`
Expected: 新しいテストだけ FAIL（URL が `/wishlist?platform=ps4`）

- [ ] **Step 3: `routerOptions`・`AppRouter`・`TestRouter` を作り、`App.tsx` を `AppRouter` に、`WishlistPage.test.tsx` を `TestRouter` に替える**

- [ ] **Step 4: 通るのを確かめる**

Run: `mise exec -- bun run test --run src/routes/WishlistPage.test.tsx src/App.test.tsx`
Expected: PASS

- [ ] **Step 5: コミット** `fix(router): render URL changes without transitions so quick taps are kept (#16)`

### Task 2: すべてのテストをアプリと同じルーターにそろえ、直接使うのを止める

**Files:**
- Modify: `eslint.config.js`、`CLAUDE.md`、`MemoryRouter` を使う残りのテスト（`src/auth/RequireAuth.test.tsx`、`src/auth/useIdleLogout.test.tsx`、`src/routes/` の `AppShell`・`ConsolePage`・`ImportPage`・`ListPage`・`LoginPage`・`RegisterPage`・`SearchPage`・`WorkPage` の `.test.tsx`、`src/test/settingsProviders.tsx`）

**Interfaces:**
- Consumes: Task 1 の `TestRouter`

- [ ] **Step 1: ESLint のルールを足す**：`src/**` に `no-restricted-imports`（`react-router` の `BrowserRouter`・`MemoryRouter`・`HashRouter`。メッセージは「アプリは src/lib/router.tsx の AppRouter、テストは src/test/TestRouter.tsx を使う（#16）」）。`src/lib/router.tsx`・`src/test/TestRouter.tsx` では off

- [ ] **Step 2: 止まるのを確かめる**

Run: `mise exec -- bun run lint`
Expected: 上の残りのテストファイルで `no-restricted-imports` のエラー

- [ ] **Step 3: 残りを `TestRouter` に替える**（props はそのまま）。`CLAUDE.md` の「テスト」に「ルーターは `src/test/TestRouter.tsx` を使う（アプリと同じ、遷移を使わない設定。#16）」を1行足す

- [ ] **Step 4: 通るのを確かめる**

Run: `mise exec -- bun run lint && mise exec -- bun run typecheck && mise exec -- bun run test --run`
Expected: すべて PASS

- [ ] **Step 5: コミット** `test: use the app's router settings in every test (#16)`

### Task 3: 一覧の対処を消し、一覧と検索のすばやい操作を確かめる

**Files:**
- Modify: `src/routes/ListPage.tsx`、`src/routes/ListPage.test.tsx`、`src/routes/SearchPage.test.tsx`

**Interfaces:**
- Consumes: Task 1 の `rapidly`・`typeNative`

- [ ] **Step 1: テストを書き替え・足す**
  - `ListPage.test.tsx` の「画面の更新を待たずに続けて選んでも、前に選んだ条件が消えない」を `rapidly` を使う形に替える（期待は今のまま `/?kind=soft&platform=sw` と棚の2作品）
  - `ListPage.test.tsx` に `test("探す欄に続けて打っても、打った文字が URL に残る")`：`typeNative` で「ド」「ドラ」「ドラゴ」を `rapidly` で続けて入れ、URL の `q` が `ドラゴ`、棚が「ドラゴンの冒険」だけ
  - `SearchPage.test.tsx` に `test("続けて打っても、打った文字が欄と URL に残る")`：同じく「ド」「ドラ」「ドラゴ」で、欄の値と URL の `?q=` が `ドラゴ`

- [ ] **Step 2: 走らせる**

Run: `mise exec -- bun run test --run src/routes/ListPage.test.tsx src/routes/SearchPage.test.tsx`
Expected: PASS（今ある対処と設定で守られていることの確認。落ちるテストは Task 1 の購入予定）

- [ ] **Step 3: `ListPage.tsx` の `latestParams`（`useRef`・`useLayoutEffect`）を消し、`update` は今描いている `params` から次の URL を作る**。コメントは設計書を指す1行にする

- [ ] **Step 4: 通るのを確かめる**

Run: `mise exec -- bun run test --run src/routes/ListPage.test.tsx src/routes/SearchPage.test.tsx && mise exec -- bun run lint && mise exec -- bun run typecheck`
Expected: PASS

- [ ] **Step 5: コミット** `refactor(list): drop the latest-params ref now that the router renders URL changes right away (#16)`

### Task 4: 本物のブラウザで確かめる（E2E）

**Files:**
- Create: `e2e/web/quick-url-state.spec.ts`

- [ ] **Step 1: テストを書く**（`test.use({ accountGroup: "quick-url-state" })`。データは変えない）
  - `test("一覧の絞り込みを続けて2つ選んでも、両方残る")`：PC の幅。`page.evaluate` で左メニューの「Nintendo Switch」と「ソフト」のチェックを、間に `setTimeout(0)` を挟んで続けて押し、URL に `kind=soft` と `platform=sw` の両方、2つのチェックが入っている
  - `test("検索の欄に続けて打っても、文字が欠けない")`：`/search` で `pressSequentially("ドットの冒険", { delay: 0 })`、欄の値と URL の `q` が「ドットの冒険」で、結果が1件
  - 購入予定は見本データが1機種だけで絞り込みが出ないので、単体テスト（Task 1）で確かめる

- [ ] **Step 2: 走らせる**

Run: `E2E_WEB_PORT=4273 E2E_RELAY_PORT=8888 mise exec -- bun run e2e:web -- quick-url-state`
Expected: PASS（Chromium・WebKit の両方）

- [ ] **Step 3: E2E 全体を走らせる**（遷移をやめて、ほかの流れが変わっていないこと）

Run: `E2E_WEB_PORT=4273 E2E_RELAY_PORT=8888 mise exec -- bun run e2e:web`
Expected: すべて PASS

- [ ] **Step 4: コミット** `test(e2e): keep quick filter taps and typing in the URL (#16)`

### Task 5: レビューと仕上げ

- [ ] **Step 1:** `codex review --base main`。指摘を1件ずつ判断し、直すものは直してテストを走らせ直してコミット、直さないものはプルリクエストの説明に書く
- [ ] **Step 2:** 最終レビュー（ブランチ全体）
- [ ] **Step 3:** `bun run lint`・`typecheck`・`test --run`、`cargo test`（先に `bun run build`）、E2E（Web版）をすべて走らせる
- [ ] **Step 4:** プッシュしてプルリクエストを作る（本文に `Closes #16`）。CI、Codex の自動レビュー、`gh pr view <番号> --json mergeable` を確かめる
