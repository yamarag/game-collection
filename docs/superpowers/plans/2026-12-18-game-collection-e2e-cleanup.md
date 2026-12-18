# E2E で残ったアカウントの掃除（イシュー #68）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 強制終了で手元の Supabase に残った E2E のアカウントと見本データを、ほかのアカウントや実行中の E2E に触れずに消す。

**Architecture:** E2E のアカウントに作るときの印（`app_metadata.e2e`）を付ける。掃除は、URL が手元かを確かめてから管理用のクライアントを作り、アカウントの一覧を全ページ読み、形・印・作られてからの時間の3つを満たすものだけを消す。E2E の始めに自動で呼び、手でも走らせられる。

**Tech Stack:** Bun、`@supabase/supabase-js` の `auth.admin`、Vitest、Playwright、WebdriverIO。

**Spec:** `docs/superpowers/specs/2026-12-18-game-collection-e2e-cleanup-design.md`

## Global Constraints

- このプルリクエストはイシュー #68 だけ。ほかの直しは混ぜない
- 消す対象：メールが `test-e2e-<UUID v4>@example.com` に完全一致、`app_metadata.e2e === true`、作られてから24時間以上
- 手元（`localhost`・`127.0.0.1`・`[::1]`）でなければ、Supabase に通信しない
- `supabase db reset` はしない。E2E をほかの worktree と同時に走らせるときは `E2E_WEB_PORT`・`E2E_RELAY_PORT` を変える
- コミットの前に `git config user.email` が `4836069+yamarag@users.noreply.github.com` であることを確かめる

## Review Focus

- 確認用らしい URL（`https://xxx.supabase.co`、`http://localhost.example.com`、`http://127.0.0.1.nip.io`）：一度も通信せずに止まる（Task 2 の単体）
- `test-e2e-` で始まるが形が違うメール（大文字、ドメイン違い、UUID でない、後ろに続きがある）：印があっても消さない（Task 2 の単体）
- 作られた時刻が読めない・未来：消さない（Task 2 の単体）
- アカウントが1000件を超える：2ページ目以降も見る（Task 2 の単体）
- 1件消せなくても、ほかは消してから失敗を伝える（Task 2 の単体）

---

### Task 1: E2E のアカウントに印を付ける

**Files:**

- Modify: `scripts/create-user.ts`、`e2e/support/account.ts`
- Test: `tests/integration/e2e-account.test.ts`

**Interfaces:**

- Produces: `UserOptions.appMetadata?: Record<string, unknown>`（`auth.admin.createUser` の `app_metadata` に渡す）。`E2E_APP_METADATA = { e2e: true }`（`e2e/support/account.ts`）

- [ ] **Step 1:** 結合テストに「`createTestAccount` で作ったアカウントの `app_metadata.e2e` が `true`」を足す（`adminClient.auth.admin.getUserById`）
- [ ] **Step 2:** `mise exec -- bun run test:integration tests/integration/e2e-account.test.ts` で落ちるのを見る
- [ ] **Step 3:** `createUser` に `appMetadata` を足し、`createTestAccount` から `E2E_APP_METADATA` を渡す
- [ ] **Step 4:** 通るのを見る。コミットする

### Task 2: 掃除の処理

**Files:**

- Create: `e2e/support/cleanup.ts`
- Test: `tests/e2e/cleanup.test.ts`、`tests/integration/e2e-cleanup.test.ts`

**Interfaces:**

- Consumes: `E2E_APP_METADATA`（Task 1）
- Produces:
  - `STALE_AFTER_MS = 24 * 60 * 60 * 1000`
  - `isStaleE2EAccount(user: { email?: string; created_at: string; app_metadata?: Record<string, unknown> }, now: Date): boolean`
  - `type CleanupAdmin = Pick<SupabaseClient["auth"]["admin"], "listUsers" | "deleteUser">`
  - `cleanupStaleE2EAccounts(opts: { url: string; secretKey: string; now?: Date; createAdmin?: (url: string, secretKey: string) => CleanupAdmin }): Promise<{ status: "not-local" } | { status: "done"; deleted: number }>`。一部を消せなければ、残りを消してから `Error` を投げる

- [ ] **Step 1:** 単体テストを書く
  - `isStaleE2EAccount`：形・印・24時間がそろえば `true`（ちょうど24時間も `true`、23時間59分は `false`）。印がない・`"true"`（文字列）・形が違う（上の Review Focus）・時刻が読めない・未来は `false`
  - `cleanupStaleE2EAccounts`：偽の `createAdmin` で、2ページにまたがる一覧から対象だけを消す。手元でない URL では `createAdmin` を呼ばず、本物のクライアントでも `fetch` が一度も呼ばれない（`vi.stubGlobal("fetch", …)`）。`deleteUser` が1件失敗しても残りを消して投げる
- [ ] **Step 2:** `bun run test --run tests/e2e/cleanup.test.ts` で落ちるのを見る
- [ ] **Step 3:** 結合テストを書く：`createTestAccount` の印つきアカウント、印のない `test-e2e-<uuid>` のアカウント、`test-<uuid>` のアカウントを作る。ほかの worktree の実行中のアカウントに触れないよう、`listUsers` をこのテストで作ったものだけに絞る `createAdmin` を渡し、`now` を25時間後にして掃除する。印つきだけが消え、その `works` の行も消え、ほかは残る。今の時刻では何も消えない
- [ ] **Step 4:** 実装する。一覧は `perPage: 1000` で返りが1000件未満になるまで読み、読み終えてから消す
- [ ] **Step 5:** 単体と結合が通るのを見る。コミットする

### Task 3: 呼び出し

**Files:**

- Create: `e2e/cleanup.ts`
- Modify: `e2e/support/cleanup.ts`、`e2e/web/global-setup.ts`、`e2e/desktop/wdio.conf.ts`、`package.json`、`CLAUDE.md`
- Test: `tests/e2e/cleanup.test.ts`

**Interfaces:**

- Produces: `cleanupBeforeE2E(local: { url: string; secretKey: string }, log?: Pick<Console, "log" | "warn">): Promise<void>`。失敗は `warn` に出して投げない。手元でなければ何もしない

- [ ] **Step 1:** 単体テストに `cleanupBeforeE2E` を足す：失敗しても投げずに `warn` に出す。消したら件数を `log` に出す。手元でなければ何も出さない
- [ ] **Step 2:** 落ちるのを見て実装する
- [ ] **Step 3:** `global-setup.ts` と `onPrepare` の最初で `cleanupBeforeE2E(readLocalSupabase())` を呼ぶ。`e2e/cleanup.ts` は `readLocalSupabase()` を読んで掃除し、件数を出す。手元でなければ終了コード 1。`package.json` に `"e2e:cleanup": "bun e2e/cleanup.ts"`。`CLAUDE.md` の E2E の節に1行足す
- [ ] **Step 4:** `bun run lint`・`bun run typecheck`・`bun run test --run`・`bun run test:integration`、`mise exec -- bun run e2e:cleanup`、ポートを変えた `mise exec -- bun run e2e:web` を通す。コミットする

### Task 4: 仕上げ

- [ ] **Step 1:** `codex review --base main` の指摘に1件ずつ対応する
- [ ] **Step 2:** Claude の最終レビュー
- [ ] **Step 3:** プッシュして CI を確かめ、`Closes #68` を入れたプルリクエストを作る
