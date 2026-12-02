# ゲーム管理アプリ P0（基盤）・P1（データとログイン）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 空のアプリがWeb・PCで起動してCIが通る土台を作り（P0）、その上に全テーブル・アクセス制御・ログイン・自動ログアウトを載せる（P1）。

**Architecture:** 1つのリポジトリに、画面（Vite＋React、PC版とWeb版で共通）、`src-tauri/`（PC版の殻）、`relay/`（Cloudflare Workersの中継役、Bunのワークスペース）、`supabase/`（テーブル定義・アクセス制御・pgTAPテスト）を置く。画面はSupabaseに公開用キーで直接つなぎ、データはすべて行レベルセキュリティで本人だけに制限する。

**Tech Stack:** mise（言語・ツールのバージョン管理）、Bun（パッケージ管理・スクリプト実行）、TypeScript、Vite、React、React Router、Tailwind CSS v4、shadcn/ui、Vitest＋Testing Library、Tauri v2、Hono＋Cloudflare Workers（`@cloudflare/vitest-plugin`（`@cloudflare/vitest-pool-workers` の後継））、Supabase CLI＋pgTAP、GitHub Actions、gitleaks

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`。全体の順番は `2026-11-30-game-collection-roadmap.md`。

## 着手前に確認したこと（2026-11-30 にすべて確定）

設計書で「実装時に相談して決める」とした内部の作りのうち、P0・P1で必要になるもの。

1. リポジトリ名：`game-collection`
2. パッケージ管理：Bun（ご指定により確定。中継役だけ別パッケージにするワークスペース構成）
3. 画面：Vite＋React＋React Router。データ取得は supabase-js（P2で TanStack Query を足す想定）
4. 書式・静的チェック：ESLint＋Prettier
5. テスト：画面とスクリプトは Vitest、データベースは pgTAP（`supabase test db`）、中継役は `@cloudflare/vitest-plugin`（`@cloudflare/vitest-pool-workers` の後継）
6. 書体：`@fontsource/zen-maru-gothic`（自前で配信し、外部のフォント配信に頼らない）
7. 手元のSupabaseは、すべてのworktreeでmainのチェックアウトから起動した1つを共有する（ポートの衝突を避けるため）
8. 機種マスターの初期値：Task 1-2 の一覧（Xbox 360・Epic・Battle.net・その他を追加済み）

## Global Constraints

- 利用者は自分だけ。新規登録画面は作らない。Supabaseの設定で新規登録そのものを無効にする（`enable_signup = false`）
- アカウントは手元で動かす作成スクリプトで作る。秘密キーは手元の `.env.local` にだけ置く
- 1時間（3,600,000ミリ秒）操作がなければ自動でログアウトし、サーバー側のセッションも終わらせる
- すべての表で行レベルセキュリティを有効にし、`owner_id = auth.uid()` の行だけ読み書きできる。未ログイン（anon）には何も許可しない
- 画面側に置いてよい接続情報は `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` だけ
- 状態は5段階（5 新品同様、4 良い、3 普通、2 傷・汚れあり、1 難あり）
- 形態はパッケージ（`package`）／ダウンロード（`download`）。ダウンロードは状態・パッケージ・説明書・写真を持たない
- 状態の写真は1本・1台につき最大5枚
- 画面の文言は日本語。新規登録・「パスワードを忘れた」への導線を置かない
- コミットにはGitHubの公開用アドレス（noreply）を使う。リポジトリのgit設定で行い、GitHubのWeb画面での操作（ファイル編集、プルリクエストのマージボタン）はしない（Web画面での操作はアカウントの本来のアドレスで記録されるため）。作業の最後にプルリクエストを作り、CIが通り、Codexの指摘への対応が済んだら、持ち主の「マージ依頼」を受けて手元で main にマージ（`git merge --no-ff <ブランチ>`）してプッシュする（依頼がないうちはマージしない）
- 公開リポジトリ。接続情報・秘密情報はコミットしない
- パッケージ管理とスクリプト実行はBun（`bun install`、`bun run <script>`、`bunx`）。ロックファイルは `bun.lock`。pnpm・npm・yarnのロックファイルは置かない
- テストは必ず `bun run test`（Vitestを動かす）で走らせる。`bun test` はBun内蔵の別のテストランナーが動くので使わない
- Vitest・Tauri CLI・wranglerはNode.js上で動くため、Node.jsも入れておく
- 言語と開発ツールのバージョンはmiseで管理する。リポジトリ直下の `mise.toml` に Node.js・Bun・Rust・Supabase CLI・gitleaks を書き、`mise.lock` もコミットする。P0の時点の最新版を正確なバージョンで固定し、上げるときは `mise upgrade` で意図して上げる
- CIも同じ `mise.toml` からツールを入れる（手元とCIでバージョンをそろえる）
- 手元で動かすスクリプト（`scripts/*.ts`）はBunでそのまま実行する（tsxなどは使わない）

## Review Focus

1. ログイン欄の前後の空白や大文字：`" Me@Example.com "` でもログインできるべき → Task 1-4 にテストを追加
2. iPhoneでアプリを裏に回して数時間後に戻る：戻った瞬間にログアウトされるべき（タイマーが止まっていても）→ Task 1-5 にテストを追加
3. 複数のタブやウィンドウ：どれか1つで操作していれば、他のタブもログアウトされないべき → Task 1-5 にテストを追加
4. JANの先頭の0や桁数違い：`"0123456789012"` は保存でき、12桁や英字は拒否されるべき → Task 1-1 にテストを追加
5. ダウンロード版に状態や箱の有無が入る：データベースが拒否すべき → Task 1-1 にテストを追加

---

## ファイル構成

```
game-collection/
  package.json（Bunのワークスペース設定を含む）, bun.lock, index.html, vite.config.ts
  tsconfig.json, tsconfig.app.json, tsconfig.node.json
  eslint.config.js, .prettierrc, components.json
  vitest.config.ts                  単体テスト（jsdom）
  vitest.integration.config.ts      手元のSupabaseを使う結合テスト（node）
  src/
    main.tsx, App.tsx, styles.css
    lib/env.ts                      画面用の接続情報の読み込み
    lib/supabase.ts                 Supabaseクライアントの作成
    auth/AuthProvider.tsx           セッションの保持と配布
    auth/RequireAuth.tsx            未ログインならログイン画面へ
    auth/idle.ts                    操作がない時間の判定（画面に依存しない）
    auth/useIdleLogout.ts           idle.ts を画面のイベントにつなぐ
    routes/LoginPage.tsx, routes/HomePage.tsx
    components/ui/                  shadcn/uiの部品
  src-tauri/                        Tauri v2
  relay/                            中継役（package.json, wrangler.toml, src/index.ts, test/）
  supabase/
    config.jsonc                    Supabase CLI 3.5.0 の設定（config.toml ではない）
    migrations/20261130000000_initial_schema.sql
    tests/*.test.sql                pgTAP
  scripts/
    setup-worktree.sh
    create-user.ts, set-password.ts
    lib/default-platforms.ts
  tests/
    integration/*.test.ts
    scripts/setup-worktree.test.ts
  docs/superpowers/specs/, docs/superpowers/plans/   設計書と計画（作成済み）
  .claude/settings.json, .claude/hooks/   Claude Codeのフック
  .github/workflows/checks.yml, ci.yml
  CLAUDE.md, DESIGN.md, README.md, .env.example, .gitignore
```

---

# P0 基盤

### Task 0-1: リポジトリと画面の土台

**事前準備（人が行う）**
- Macにmiseを入れ、シェルで有効にしておく（`mise activate`）
- GitHubに公開リポジトリ `game-collection` を作り、Macのまとめ役フォルダ `~/work/personal/` の中（`~/work/personal/game-collection`）にclone
- GitHubアカウントのメール設定は変えない（会社でも使うアカウントのため）。代わりに、このリポジトリのgit設定で公開用アドレス（`4836069+yamarag@users.noreply.github.com`）を使う（clone時に設定済み）
- このリポジトリの秘密情報の検出とプッシュ時のブロックが有効になっていることを確認（新しい公開リポジトリでは既定で有効）

**Files:**
- Create: `mise.toml`, `mise.lock`, `package.json`, `index.html`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `.prettierrc`, `components.json`, `vitest.config.ts`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/test/setup.ts`
- Test: `src/App.test.tsx`

**Interfaces:**
- Produces: `package.json` のスクリプト `dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `format`

- [ ] **Step 0: ツールのバージョンをmiseで固定する**

`mise.toml` の `[tools]` に `node`・`bun`・`rust`・Supabase CLI・gitleaks を、その時点の最新の正確なバージョンで書く（Supabase CLIとgitleaksはmiseのaquaバックエンドを使う）。`[settings]` に `lockfile = true` を書き、`mise install` で入れて `mise.lock` を作る。

Run: `mise install && node -v && bun -v && rustc -V && supabase -v && gitleaks version`
Expected: `mise.toml` に書いたバージョンがそれぞれ表示される

- [ ] **Step 1: Write the failing test**

```tsx
// src/App.test.tsx
import { render, screen } from "@testing-library/react";
import App from "./App";

test("アプリ名が表示される", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test --run src/App.test.tsx`
Expected: FAIL（`App` がない、またはテスト環境が未設定）

- [ ] **Step 3: Vite＋React＋TypeScriptを用意し、Tailwind CSS v4とshadcn/uiを初期化。`src/App.tsx` は見出し「コレクション」だけを描く**

`styles.css` で `@fontsource/zen-maru-gothic` の400と500を読み込み、本文の書体にする。`bunx shadcn@latest init` で `components.json` を作る（角の丸みは大きめ、色はニュートラル）。

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test --run && bun run lint && bun run typecheck && bun run build`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: scaffold web app with React, Tailwind, shadcn/ui"
```

### Task 0-2: PC版（Tauri）の殻

**Files:**
- Create: `src-tauri/`（`bun run tauri init` 相当）、`src-tauri/src/lib.rs`
- Test: `src-tauri/src/lib.rs` の `#[cfg(test)]`

**Interfaces:**
- Produces: Tauriコマンド `app_version() -> String`（後のP8で更新機能の表示に使う）

- [ ] **Step 1: Write the failing test**

```rust
#[cfg(test)]
mod tests {
    #[test]
    fn app_version_matches_package() {
        assert_eq!(super::app_version(), env!("CARGO_PKG_VERSION"));
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: FAIL（`app_version` がない）

- [ ] **Step 3: Tauri v2を初期化し、`#[tauri::command] fn app_version() -> String` を `src-tauri/src/lib.rs` に追加して登録する**

開発時は Vite の開発サーバー、ビルド時は `dist/` を読む（`tauri.conf.json` の `beforeDevCommand` は `bun run dev`、`beforeBuildCommand` は `bun run build`）。アプリ名「コレクション」、識別子は `io.github.<GitHubユーザー名>.game-collection`。

- [ ] **Step 4: Run test to verify it passes**

Run: `cargo test --manifest-path src-tauri/Cargo.toml && cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings`
Expected: PASS。さらにMacで `bun run tauri dev` を実行し、「コレクション」と出たウィンドウが開くことを目で確認

- [ ] **Step 5: Commit**

```bash
git add src-tauri package.json bun.lock
git commit -m "chore: add Tauri v2 desktop shell"
```

### Task 0-3: 中継役の土台

**Files:**
- Modify: `package.json`（`"workspaces": ["relay"]` を追加）
- Create: `relay/package.json`, `relay/wrangler.toml`, `relay/tsconfig.json`, `relay/vitest.config.ts`, `relay/src/index.ts`
- Test: `relay/test/health.test.ts`

**Interfaces:**
- Produces: `GET /health` → `200 {"ok":true}`。P3はこの Hono アプリ（`relay/src/index.ts` の `export default app`）に機能を足す

- [ ] **Step 1: Write the failing test**

```ts
// relay/test/health.test.ts
import { SELF } from "cloudflare:test";

test("health は ok を返す", async () => {
  const res = await SELF.fetch("https://relay.test/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run --cwd relay test --run`
Expected: FAIL

- [ ] **Step 3: Hono で `relay/src/index.ts` を作り `/health` を実装。`wrangler.toml` の名前は `game-collection-relay`**

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run --cwd relay test --run`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json relay bun.lock
git commit -m "chore: add Cloudflare Workers relay skeleton"
```

### Task 0-4: Supabaseの土台

**Files:**
- Create: `supabase/config.jsonc`（`supabase init`）, `supabase/tests/00_smoke.test.sql`

**Interfaces:**
- Produces: `supabase/config.jsonc` の `auth.enable_signup = false`（CLI 3.5.0 に `[auth.email] enable_signup` はない）

- [ ] **Step 1: Write the failing test**

```sql
-- supabase/tests/00_smoke.test.sql
begin;
select plan(1);
select has_extension('pgtap');
select * from finish();
rollback;
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase test db`
Expected: FAIL（`supabase init` 前は設定がない）

- [ ] **Step 3: `supabase init` を実行し、`config.jsonc` で新規登録を無効にする**

- [ ] **Step 4: Run test to verify it passes**

Run: `supabase start && supabase test db`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "chore: init Supabase with signups disabled"
```

### Task 0-5: AIエージェント向けの文書とworktreeの準備

**Files:**
- Create: `CLAUDE.md`, `DESIGN.md`, `.env.example`, `.gitignore`, `scripts/setup-worktree.sh`, `.claude/settings.json`, `.claude/hooks/guard.ts`, `.claude/hooks/format.ts`
- Modify: `README.md`（手元で動かす手順を書き足す）
- Test: `tests/scripts/setup-worktree.test.ts`, `tests/scripts/claude-hooks.test.ts`

**Interfaces:**
- Produces: `.claude/hooks/guard.ts` — Claude CodeのPreToolUseフック。標準入力のJSON（`tool_name`、`tool_input`）を読み、次の場合は終了コード2と理由（標準エラー）で止める。それ以外は終了コード0
  - Edit・Write・MultiEdit で、`file_path` のファイル名が `.env.local`、`.env.*.local`、`.dev.vars`、または `bun.lock`、`mise.lock`（ロックファイルはBunとmiseのコマンドで更新する）
  - Bash で、コマンドに単語としての `bun test` が含まれる（`bun run test` は通す）
- Produces: `.claude/hooks/format.ts` — PostToolUseフック。Edit・Write・MultiEditで書いたファイルが Prettierの対象（`.ts`、`.tsx`、`.css`、`.json`、`.md`）なら `bunx prettier --write <file>` を実行する。Prettierの失敗では作業を止めない（常に終了コード0）
- Produces: `.claude/settings.json` — 上の2つを `bun "$CLAUDE_PROJECT_DIR/.claude/hooks/<名前>.ts"` で登録する（PreToolUseのmatcherは `Edit|Write|MultiEdit|Bash`、PostToolUseは `Edit|Write|MultiEdit`）
- Produces: `scripts/setup-worktree.sh` — 新しいworktreeで実行すると、メインのworktreeから `.env.local` と `relay/.dev.vars` を、まだない場合だけコピーする。既存のファイルは上書きしない。続けて、miseが入っていれば `mise trust`（worktreeは別の場所にできるため、その場所の `mise.toml` を信頼する設定が必要）と `mise install`、最後に `bun install` を実行する

- [ ] **Step 1: Write the failing test**

```ts
// tests/scripts/setup-worktree.test.ts
// 一時フォルダにgitリポジトリとworktreeを作って検証する
test("メインのworktreeから .env.local をコピーする", () => { /* main に .env.local を置き、worktreeで実行 → worktreeに同じ内容がある */ });
test("worktreeに既にある .env.local は上書きしない", () => { /* worktree側の内容が変わらない */ });
test("メインに .env.local がなければ、何もせず成功し案内を表示する", () => { /* 終了コード0、標準出力に「.env.local がありません」 */ });
test("miseが入っていない環境でも失敗せず、『mise が見つかりません』と案内する", () => { /* PATHからmiseを外して実行 → 終了コード0 */ });

// tests/scripts/claude-hooks.test.ts
// guard.ts に標準入力でJSONを渡して実行し、終了コードを確かめる
test.each([".env.local", "relay/.dev.vars", "bun.lock", "mise.lock"])("%s の編集は止める（終了コード2）", (path) => { /* {tool_name:"Edit", tool_input:{file_path: path}} */ });
test("src/App.tsx の編集は通す（終了コード0）", () => {});
test("`bun test` は止め、`bun run test` は通す", () => { /* {tool_name:"Bash", tool_input:{command}} */ });
test(".env.example の編集は通す", () => {});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test --run tests/scripts`
Expected: FAIL（スクリプトとフックがまだない）

- [ ] **Step 3: `scripts/setup-worktree.sh` と `.claude/hooks/` の2つ、`.claude/settings.json` を実装。メインのworktreeは `git worktree list --porcelain` の先頭で求める**

- [ ] **Step 4: 文書を書く**

- `CLAUDE.md`：ツールのバージョンはmiseで管理し、勝手に上げないこと（上げるときは相談して `mise upgrade`）、パッケージ管理はBunであること（`bun test` ではなく `bun run test`）、テストを先に書くこと、各テストの走らせ方（単体・結合・DB・中継役・Rust）、手元のSupabaseはメインのチェックアウトで起動したものを共有すること、新しいworktreeでは最初に `scripts/setup-worktree.sh` を実行すること、秘密情報をコミットしないこと、コミット前に `git config user.email` が公開用アドレスであることを確かめ、GitHubのWeb画面での操作（ファイル編集、マージボタン）はしないこと、プルリクエストのマージは持ち主の「マージ依頼」を受けて手元で行い、依頼がないうちはマージしないこと、画面側に置いてよい接続情報、設計書（`docs/superpowers/specs/`）と計画（`docs/superpowers/plans/`）の場所、設計書にない判断は人に相談してから進めること、`.claude/` のフックが何を止めるか
- `DESIGN.md`：設計書「画面とデザインの方針」の内容（明るく今時風、shadcn/ui、Zen Maru Gothic、太さ2種類、機種バッジ、状態メーター、操作で配置をずらさない、ライト／ダーク、frontend-designの方針に沿う）
- `.env.example`：`VITE_SUPABASE_URL=`、`VITE_SUPABASE_PUBLISHABLE_KEY=`、`SUPABASE_URL=`、`SUPABASE_SECRET_KEY=`（値は空。秘密キーは画面側に入れない旨のコメント）
- `.gitignore`：`.env.local`、`.env*.local`、`relay/.dev.vars`、`src-tauri/target`、`dist`
- `README.md`：手元で動かす手順（miseとBunの準備、`.env.local` の作り方、手元のSupabaseの起動、アカウント作成、`bun run dev` と `bun run tauri dev`）

- [ ] **Step 5: Run test to verify it passes**

Run: `bun run test --run tests/scripts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add CLAUDE.md DESIGN.md README.md .env.example .gitignore .claude scripts tests
git commit -m "chore: add agent guide, design rules, Claude Code hooks, and worktree setup"
```

### Task 0-6: CI

**Files:**
- Create: `.github/workflows/checks.yml`（`on: workflow_call`）, `.github/workflows/ci.yml`（`on: push, pull_request` で `checks.yml` を呼ぶ）

**Interfaces:**
- Produces: ジョブ `web`（lint, typecheck, 単体テスト, build）、`relay`（テスト）、`rust`（fmt --check, clippy, test。UbuntuにはTauriに必要なWebKitGTKなどを入れる）、`database`（`supabase start` → `supabase test db` → `bun run test:integration`）、`secrets`（gitleaks）。P1以降はここにテストが自動で乗る

- [ ] **Step 1: ワークフローを書く**

すべて `runs-on: ubuntu-latest`。ツールはmise公式のアクション（`jdx/mise-action`）で `mise.toml` から入れ、`bun install --frozen-lockfile` で依存を入れる。`permissions: contents: read`。他人が作ったアクションはコミットの固有番号で固定する。`pull_request` は外部の人からのものでもSecretsを使わない（このワークフローはSecretsを使わない）。

- [ ] **Step 2: ブランチをプッシュしてCIを確かめる（ここではプルリクエストを作らない）**

Run: `git push -u origin HEAD` → `gh run watch`
Expected: 5つのジョブがすべて成功

- [ ] **Step 3: わざと秘密情報らしい文字列を含むコミットで `secrets` ジョブが失敗することを確かめ、そのコミットを取り消す**

- [ ] **Step 4: Commit**

```bash
git add .github
git commit -m "ci: add reusable checks workflow"
```

---

# P1 データとログイン

### Task 1-1: テーブルとアクセス制御

**Files:**
- Create: `supabase/migrations/20261130000000_initial_schema.sql`
- Test: `supabase/tests/10_rls.test.sql`, `supabase/tests/11_constraints.test.sql`

**Interfaces:**
- Produces（P2以降はすべてこの名前を使う）:

```sql
-- 共通：すべての表に owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade
-- 共通：id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now()

platforms(id, owner_id, name text not null, short_label text not null,
          color text not null check (color in ('red','orange','yellow','green','aqua','blue','violet','magenta','gray')),
          sort_order int not null, created_at, unique (owner_id, name))

works(id, owner_id, title text not null check (length(btrim(title)) > 0),
      cover_image_key text, created_at)

editions(id, owner_id, work_id uuid not null references works on delete cascade,
         platform_id uuid not null references platforms,
         edition_name text,                       -- 通常版・限定版などの区別（任意）
         jan text check (jan ~ '^([0-9]{8}|[0-9]{13})$'),
         image_key text, source text check (source in ('rakuten','yahoo','igdb','manual')),
         source_ref text, created_at)

copies(id, owner_id, edition_id uuid not null references editions on delete cascade,
       format text not null check (format in ('package','download')),
       condition smallint check (condition between 1 and 5),
       has_box boolean, has_manual boolean, memo text not null default '', created_at,
       check ((format = 'download' and condition is null and has_box is null and has_manual is null)
           or (format = 'package' and condition is not null and has_box is not null and has_manual is not null)))

console_models(id, owner_id, platform_id uuid not null references platforms,
               model_number text, color_edition text,
               jan text check (jan ~ '^([0-9]{8}|[0-9]{13})$'),
               image_key text, source text check (source in ('rakuten','yahoo','igdb','manual')),
               source_ref text, created_at)

console_units(id, owner_id, console_model_id uuid not null references console_models on delete cascade,
              condition smallint not null check (condition between 1 and 5),
              has_box boolean not null, has_manual boolean not null, has_accessories boolean not null,
              memo text not null default '', created_at)

photos(id, owner_id, copy_id uuid references copies on delete cascade,
       console_unit_id uuid references console_units on delete cascade,
       image_key text not null, created_at,
       check (num_nonnulls(copy_id, console_unit_id) = 1))
-- 1本・1台あたり5枚を超える挿入はトリガーで拒否（エラーメッセージ：'photo limit exceeded'）
-- ダウンロード版の copy に写真を付ける挿入もトリガーで拒否（'download copies cannot have photos'）

wishlist_items(id, owner_id, edition_id uuid not null references editions on delete cascade,
               memo text not null default '', created_at)

user_settings(owner_id uuid primary key default auth.uid() references auth.users on delete cascade,
              source_priority text[] not null default '{rakuten,yahoo,igdb}')
```

- 各表：`enable row level security`。`anon` からは `revoke all`。`authenticated` には select/insert/update/delete を許可し、ポリシーはすべて `using (owner_id = auth.uid()) with check (owner_id = auth.uid())`（`user_settings` も同じ）
- 他人の行を参照する外部キー（例：他人の `platform_id` を自分の `editions` に入れる）を防ぐため、参照先の `owner_id` が一致することをトリガーで確かめる

- [ ] **Step 1: Write the failing tests**

`10_rls.test.sql`：テスト内で `auth.users` に利用者AとBを作り、`set local role` と `request.jwt.claims` で切り替えて確かめる。

```sql
-- 例（全表について同じ形で書く）
select is_empty($$ select * from works $$, '未ログインでは works が見えない');           -- role anon
select results_eq($$ select count(*) from works $$, array[1::bigint], 'Aは自分の1件だけ見える'); -- role authenticated, sub=A
select throws_ok($$ insert into works(owner_id, title) values ('<B>', 'x') $$, '42501');      -- AがBとして挿入できない
select is_empty($$ update works set title='y' where owner_id='<B>' returning id $$, 'AはBの行を更新できない');
select throws_ok($$ insert into editions(work_id, platform_id) values ('<Aのwork>', '<Bのplatform>') $$, NULL, '他人の機種は参照できない');
```

`11_constraints.test.sql`：

```sql
select lives_ok($$ insert into editions(work_id, platform_id, jan) values (..., '0123456789012') $$, '先頭0の13桁JANは保存できる');
select throws_ok($$ insert into editions(..., jan) values (..., '123456789012') $$, '23514', '12桁は拒否');
select throws_ok($$ insert into editions(..., jan) values (..., '49012345678AB') $$, '23514', '英字は拒否');
select throws_ok($$ insert into copies(edition_id, format, condition) values (..., 'download', 3) $$, '23514', 'ダウンロード版に状態は入れられない');
select throws_ok($$ insert into copies(edition_id, format) values (..., 'package') $$, '23514', 'パッケージ版は状態・箱・説明書が必須');
select throws_ok($$ insert into works(title) values ('   ') $$, '23514', '空白だけのタイトルは拒否');
select throws_ok($$ /* 6枚目の写真 */ $$, 'P0001', 'photo limit exceeded');
select throws_ok($$ /* ダウンロード版への写真 */ $$, 'P0001', 'download copies cannot have photos');
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `supabase db reset && supabase test db`
Expected: FAIL（表がない）

- [ ] **Step 3: マイグレーション `20261130000000_initial_schema.sql` を上のInterfacesどおりに書く**

- [ ] **Step 4: Run tests to verify they pass**

Run: `supabase db reset && supabase test db`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "feat(db): add schema with row level security"
```

### Task 1-2: 新規登録の無効化の確認とアカウント作成スクリプト

**Files:**
- Create: `scripts/create-user.ts`, `scripts/set-password.ts`, `scripts/lib/default-platforms.ts`, `vitest.integration.config.ts`, `tests/integration/helpers.ts`
- Test: `tests/integration/signup-disabled.test.ts`, `tests/integration/create-user.test.ts`

**Interfaces:**
- Produces:
  - `createUser(opts: { url: string; secretKey: string; email: string; password: string }): Promise<{ userId: string }>` — ユーザーを作り（メール確認済み）、`DEFAULT_PLATFORMS` をその人の `platforms` に入れ、`user_settings` を作る。同じメールが既にあれば `Error('既に登録されています')`
  - `setPassword(opts: { url: string; secretKey: string; email: string; password: string }): Promise<void>`
  - CLI：`bun run user:create <email>` / `bun run user:set-password <email>`（パスワードは画面に出さずに2回入力。12文字未満なら拒否）。`--password-stdin` でテストから渡せる
  - `type PlatformColor = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'violet' | 'magenta' | 'gray'`（`platforms.color` の制約と同じ。P2の機種バッジもこの型を使う）
  - `DEFAULT_PLATFORMS: ReadonlyArray<{ name: string; shortLabel: string; color: PlatformColor; sortOrder: number }>`
  - `tests/integration/helpers.ts`：`url`・`publishableKey`・`secretKey`（`supabase status -o env` から読む）、`publicClient`（公開用キーのクライアント）、`signedInClient(email: string, password: string): Promise<SupabaseClient>`、テストごとに一意のメールを作る `uniqueEmail(): string`
- 初期の機種（並び順どおり。名前／略称／色）：Nintendo Switch 2／SW2／red、Nintendo Switch／SW／red、PlayStation 5／PS5／blue、PlayStation 4／PS4／blue、PlayStation 3／PS3／blue、PlayStation 2／PS2／blue、PlayStation／PS／blue、PlayStation Vita／Vita／blue、PSP／PSP／blue、Xbox Series X|S／XSX／green、Xbox One／XB1／green、Xbox 360／X360／green、Wii U／WiiU／aqua、Wii／Wii／aqua、ニンテンドー3DS／3DS／red、ニンテンドーDS／DS／red、ゲームボーイアドバンス／GBA／violet、ゲームボーイ・ゲームボーイカラー／GB／violet、ニンテンドーゲームキューブ／GC／violet、NINTENDO64／64／orange、スーパーファミコン／SFC／violet、ファミリーコンピュータ／FC／red、メガドライブ／MD／magenta、セガサターン／SS／magenta、ドリームキャスト／DC／orange、PCエンジン／PCE／orange、Steam（PC）／Steam／gray、Epic Games Store（PC）／Epic／gray、Battle.net（PC）／BNet／gray、その他／他／gray（常に最後。どの機種にも当てはまらないときに選ぶ）

- [ ] **Step 1: Write the failing tests**

```ts
// tests/integration/signup-disabled.test.ts
test("公開用キーで新規登録しようとしても拒否される", async () => {
  const { data, error } = await publicClient.auth.signUp({ email: "x@example.com", password: "long-enough-pass" });
  expect(error).not.toBeNull();
  expect(data.user).toBeNull();
});

// tests/integration/create-user.test.ts
test("作成したユーザーでログインでき、初期の機種が入っている", async () => {
  const { userId } = await createUser({ url, secretKey, email, password });
  const client = await signedInClient(email, password);
  const { data } = await client.from("platforms").select("name").order("sort_order");
  expect(data!.map((p) => p.name)).toEqual(DEFAULT_PLATFORMS.map((p) => p.name));
  expect((await client.from("user_settings").select("source_priority").single()).data!.source_priority)
    .toEqual(["rakuten", "yahoo", "igdb"]);
});
test("同じメールで2回作ると '既に登録されています'", async () => { /* rejects.toThrow('既に登録されています') */ });
test("setPassword の後は新しいパスワードでだけログインできる", async () => { /* 古い方は失敗、新しい方は成功 */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test:integration`
Expected: FAIL（`createUser` がない）。新規登録のテストは Task 0-4 の設定で既に通ることがある。その場合は `config.jsonc` の `auth.enable_signup` を一時的に `true` にして失敗することを確かめ、戻す

- [ ] **Step 3: `scripts/lib/default-platforms.ts`、`scripts/create-user.ts`、`scripts/set-password.ts` を実装**

`package.json` のスクリプトは `"user:create": "bun scripts/create-user.ts"` のようにBunで直接実行する。`SUPABASE_URL` と `SUPABASE_SECRET_KEY` は `.env.local` から読む。結合テストは `supabase status -o env` の値を使う。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test:integration`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add scripts tests/integration vitest.integration.config.ts package.json
git commit -m "feat(auth): add account creation scripts and default platforms"
```

### Task 1-3: Supabaseクライアントとログイン状態

**Files:**
- Create: `src/lib/env.ts`, `src/lib/supabase.ts`, `src/auth/AuthProvider.tsx`, `src/auth/RequireAuth.tsx`, `src/routes/HomePage.tsx`
- Modify: `src/App.tsx`（ルーティング：`/login` と、`RequireAuth` で守った `/`）
- Test: `src/lib/env.test.ts`, `src/auth/RequireAuth.test.tsx`

**Interfaces:**
- Produces:
  - `readPublicEnv(env: Record<string, string | undefined>): { supabaseUrl: string; supabasePublishableKey: string }` — どちらかが空なら `Error('VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を .env.local に設定してください')`
  - `createSupabaseClient(): SupabaseClient`
  - `<AuthProvider client={SupabaseClient}>` と `useAuth(): { session: Session | null; loading: boolean; client: SupabaseClient }`
  - `<RequireAuth>` — 読み込み中は何も描かず、未ログインなら `/login` へ移動

- [ ] **Step 1: Write the failing tests**

```ts
test("接続情報が欠けていると設定方法を示すエラー", () => {
  expect(() => readPublicEnv({ VITE_SUPABASE_URL: "" })).toThrow("VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を .env.local に設定してください");
});
test("未ログインで / を開くとログイン画面へ", async () => { /* セッションなしの偽クライアントで描画 → 見出し「ログイン」 */ });
test("ログイン済みなら / の中身が見える", async () => { /* セッションありの偽クライアント → 見出し「コレクション」 */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/lib src/auth`
Expected: FAIL

- [ ] **Step 3: 上のInterfacesどおりに実装。`AuthProvider` は `getSession()` と `onAuthStateChange` でセッションを保つ**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/lib src/auth`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat(auth): add Supabase client, auth provider, and route guard"
```

### Task 1-4: ログイン画面

**Files:**
- Create: `src/routes/LoginPage.tsx`
- Test: `src/routes/LoginPage.test.tsx`

**Interfaces:**
- Consumes: `useAuth()`
- Produces: `/login`。入力欄「メールアドレス」「パスワード」、ボタン「ログイン」。成功したら `/` へ

- [ ] **Step 1: Write the failing tests**

```tsx
test("新規登録やパスワード再設定への導線がない", () => {
  renderLogin();
  expect(screen.queryByText(/新規登録|アカウントを作成|パスワードを忘れ/)).toBeNull();
});
test("失敗すると『メールアドレスかパスワードが違います』と出る", async () => { /* signInWithPassword がエラーを返す偽クライアント */ });
test("前後の空白と大文字を含むメールでもログインできる", async () => {
  // " Me@Example.com " を入力 → signInWithPassword が { email: "me@example.com" } で呼ばれる
});
test("?reason=idle で来たら『1時間操作がなかったため、ログアウトしました』と出る", () => { /* ... */ });
test("送信中はボタンを押せず、二重に送らない", async () => { /* signInWithPassword が1回だけ呼ばれる */ });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/LoginPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: shadcn/ui の `Input`・`Button`・`Label`・`Card` で実装する。メールは `trim().toLowerCase()` してから送る**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/routes/LoginPage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat(auth): add login page"
```

### Task 1-5: 1時間操作がなければ自動ログアウト

**Files:**
- Create: `src/auth/idle.ts`, `src/auth/useIdleLogout.ts`
- Modify: `src/auth/RequireAuth.tsx`（ログイン中だけ `useIdleLogout` を動かす）
- Test: `src/auth/idle.test.ts`, `src/auth/useIdleLogout.test.tsx`

**Interfaces:**
- Produces:

```ts
export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;
export const LAST_ACTIVITY_KEY = "gc:lastActivityAt";

export interface IdleTracker {
  recordActivity(): void;   // 最後の操作時刻を保存（保存は30秒に1回まで）
  check(): boolean;         // 時間切れなら onTimeout を1回だけ呼んで true
}
export function createIdleTracker(opts: {
  timeoutMs: number;
  now: () => number;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  onTimeout: () => void;
}): IdleTracker;

export function useIdleLogout(client: SupabaseClient): void;
// pointerdown / keydown / wheel / touchstart で recordActivity、60秒ごとと visibilitychange（表示に戻ったとき）と起動時に check。
// 時間切れなら client.auth.signOut({ scope: "local" })（この端末のセッションだけ終える。既定の global は他の端末も巻き込むため使わない）→ /login?reason=idle へ。
```

- [ ] **Step 1: Write the failing tests**

```ts
test("59分59秒では時間切れにならない", () => { /* now を進めて check() === false */ });
test("60分たつと onTimeout が1回だけ呼ばれる", () => { /* check() を2回呼んでも onTimeout は1回 */ });
test("操作があると時間がリセットされる", () => { /* 30分後に recordActivity → さらに59分後でも false */ });
test("起動時、保存された最後の操作が60分以上前なら即時間切れ", () => { /* storage に古い時刻 → 最初の check() が true */ });
test("別のタブでの操作（同じstorage）も操作として扱う", () => {
  // tracker A と B が同じ storage を共有。A で recordActivity → B の check() は false
});
// useIdleLogout.test.tsx
test("裏に回して61分後に表示に戻ると、その場で signOut して /login?reason=idle へ", async () => {
  // タイマーは進めず、now だけ61分進めて visibilitychange を発火
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/auth`
Expected: FAIL

- [ ] **Step 3: `createIdleTracker` と `useIdleLogout` を実装**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/auth`
Expected: PASS

- [ ] **Step 5: 手で確認**

`IDLE_TIMEOUT_MS` を一時的に1分にして、Web版とPC版（`bun run tauri dev`）で、放置するとログイン画面に戻り「1時間操作がなかったため、ログアウトしました」と出ることを確かめる。値を戻す

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat(auth): sign out after one hour of inactivity"
```

### Task 1-6: P0・P1の仕上げ

- [ ] **Step 1: CIで全ジョブが通ることを確認**

Run: `git push` → `gh run watch`
Expected: `web`・`relay`・`rust`・`database`・`secrets` がすべて成功

- [ ] **Step 2: 手元のSupabaseに自分のアカウントを作り、Web版とPC版でログインできることを確認**

Run: `bun run user:create <自分のメール>` → `bun run dev` と `bun run tauri dev` でログイン
Expected: ログイン後に「コレクション」と表示される

- [ ] **Step 3: プルリクエストを作る**

finishing-a-development-branch で「プッシュしてプルリクエストを作る」を選ぶ（「手元でマージする」は選ばない）。ここではマージしない。CIが通り、Codexの指摘への対応が済んだら、持ち主が判断して「マージして」と依頼する。

- [ ] **Step 4: マージ依頼を受けたら main にマージする**

依頼を受けるまでは何もしない。依頼を受けたら、`CLAUDE.md` の「マージ依頼」の手順で進める。

Run: `git config user.email` → `git merge --no-ff <ブランチ>`（main で）→ `git push origin main` → `gh pr view <番号> --json state`
Expected: `user.email` が公開用アドレスで、プルリクエストの `state` が `MERGED`

その後、リモートの作業ブランチを消す（`git push origin --delete <ブランチ>`）。すでに消えていてエラーになったときはそのままでよい
