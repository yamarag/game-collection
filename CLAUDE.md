# game-collection：AIエージェント向けの案内

手持ちのゲームソフトとゲーム機を管理するアプリ。画面はVite＋React（Tailwind、shadcn/ui）、デスクトップはTauri v2（`src-tauri/`）、中継役はCloudflare WorkersのHono（`relay/`）、データはSupabase（`supabase/`）。利用者は持ち主1人だけ。公開リポジトリなので、接続情報や秘密情報は入れない。

## 先に読むもの

- 設計書：`docs/superpowers/specs/`。実装計画：`docs/superpowers/plans/`。中身の正本は設計書
- 画面を作るときは `DESIGN.md` も読む
- 設計書にない判断は、勝手に進めず、人に相談してから決める

## ツールとパッケージ

- Node.js・Bun・Rust・Supabase CLI・gitleaksのバージョンは `mise.toml` と `mise.lock` で管理する。勝手に上げない。上げるときは相談して `mise upgrade`
- パッケージ管理はBun（`bun install`、`bun run <script>`、`bunx`）。ロックファイルは `bun.lock` だけ。npm・pnpm・yarnは使わない
- 手元で動かすスクリプト（`scripts/*.ts`）はBunでそのまま実行する

## worktree

新しいworktreeを作ったら、最初に `scripts/setup-worktree.sh` を実行する。メインのworktreeから `.env.local` と `relay/.dev.vars` を（なければ）コピーし、`mise trust`、`mise install`、`bun install` を行う。

## テスト

先にテストを書き、落ちるのを確かめてから実装する。テストは必ず `bun run test` で走らせる。`bun test` はBun内蔵の別のテストランナーが動くので使わない。

| 種類                         | コマンド                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 単体（画面・スクリプト）     | `bun run test --run`                                                                                                            |
| 結合（手元のSupabaseに接続） | `bun run test:integration`                                                                                                      |
| データベース（pgTAP）        | `supabase test db`                                                                                                              |
| 中継役                       | `bun run --cwd relay test --run`                                                                                                |
| Rust                         | `cargo test --manifest-path src-tauri/Cargo.toml`（先に `bun run build` で `dist/` を作る）。`cargo clippy`・`cargo fmt` も通す |

ほかに `bun run lint`、`bun run typecheck`、`bun run format` がある。

## Supabase

- 手元のSupabaseは、メインのチェックアウトで起動したものを、すべてのworktreeで共有する（コンテナは `project_id` ごと。ここでは `game-collection`）。worktreeごとに起動しない
- 注意：共有しているので、どのworktreeから `supabase db reset` やマイグレーションを実行しても、すべてのworktreeのスキーマが変わり、手元のアカウントも消える。実行後は `bun run user:create` でアカウントを作り直す
- 設定ファイルはSupabase CLI 3.5.0の `supabase/config.jsonc`（`config.toml` ではない）。新規登録は `auth.enable_signup = false` で無効にしている
- 行レベルセキュリティはすべての表で有効。`owner_id = auth.uid()` の行だけ読み書きできる

## 秘密情報

- 秘密情報はコミットしない。`.env.local`、`.env.*.local`、`relay/.dev.vars` は `.gitignore` に入れてある。ひな形は `.env.example`
- 画面側（`VITE_` で始まる変数）に置いてよいのは `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` だけ。`SUPABASE_SECRET_KEY` は画面側に入れない
- 持ち主のパスワードを代わりに入力しない

## git

- コミットの前に `git config user.email` が公開用アドレス（`4836069+yamarag@users.noreply.github.com`）であることを確かめる。違えば直す
- GitHubのWeb画面でのファイル編集やプルリクエストのマージはしない。マージは手元で行い、mainにプッシュする

## `.claude/` のフック

`.claude/settings.json` に登録したフック（TypeScript、Bunで実行）が次を行う。

- `guard.ts`（編集・実行の前）：次を止める
  - `.env.local`、`.env.*.local`、`.dev.vars` の編集。接続情報は人が管理する
  - `bun.lock`、`mise.lock` の編集。ロックファイルはBunとmiseのコマンドで更新する
  - `bun test` の実行。`bun run test` を使う
- `format.ts`（編集・書き込みの後）：`.ts`、`.tsx`、`.css`、`.json`、`.md` のファイルをPrettierで整える。失敗しても止まらない
