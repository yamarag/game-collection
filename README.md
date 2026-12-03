# game-collection

手持ちのゲームソフトとゲーム機を管理するアプリ。家ではPC（Mac・Windows）で整理し、買い物中はiPhoneで「持っているか」を確かめる。

いまは基盤（P0）とデータ・ログイン（P1）まで。設計と実装計画に沿って、画面を順に作っている。

- 設計書：[docs/superpowers/specs/2026-11-30-game-collection-design.md](docs/superpowers/specs/2026-11-30-game-collection-design.md)
- 実装のロードマップ：[docs/superpowers/plans/2026-11-30-game-collection-roadmap.md](docs/superpowers/plans/2026-11-30-game-collection-roadmap.md)
- 最初の実装計画（P0 基盤・P1 データとログイン）：[docs/superpowers/plans/2026-11-30-game-collection-p0-p1-foundation-auth.md](docs/superpowers/plans/2026-11-30-game-collection-p0-p1-foundation-auth.md)

## 手元で動かす

### 1. ツールを用意する

[mise](https://mise.jdx.dev/) を入れてから、リポジトリ直下で次を実行する。Node.js・Bun・Rust・Supabase CLI・gitleaksが、`mise.toml` のバージョンで入る。

```bash
mise trust
mise install
bun install
```

別のworktreeで作業するときは、代わりに `scripts/setup-worktree.sh` を実行する（`.env.local` のコピーも行う）。

`bun install` は、コミットの前に gitleaks で秘密情報を調べる git のフック（`.githooks/pre-commit`）も登録する。

### 2. 手元のSupabaseを起動する

Docker（または互換のコンテナ環境）を動かしたうえで、次を実行する。

```bash
supabase start
supabase status -o env
```

### 3. `.env.local` を作る

`.env.example` を `.env.local` にコピーし、`supabase status -o env` の値を入れる。`.env.local` はコミットしない。

- `VITE_SUPABASE_URL`、`SUPABASE_URL`：`API_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`：`ANON_KEY`（または `PUBLISHABLE_KEY`）
- `SUPABASE_SECRET_KEY`：`SERVICE_ROLE_KEY`（または `SECRET_KEY`）。手元のスクリプト専用で、画面側には入れない

### 4. アカウントを作る

新規登録の画面はない。アカウントは手元のスクリプトで作る。パスワードは12文字以上。

```bash
bun run user:create <メールアドレス>          # アカウントと初期の機種を作る
bun run user:set-password <メールアドレス>    # パスワードを変える
bun run seed:sample <メールアドレス>          # 手元の Supabase にだけ、画面確認用の見本データを入れる（データがあるアカウントには入れない）
```

パスワードは実行中に入力する。パイプで渡すときは `--password-stdin` を付ける。スクリプトはBunが `.env.local` を自動で読むので、`SUPABASE_URL` と `SUPABASE_SECRET_KEY` を入れておく（手元の値は `supabase status -o env` の `API_URL` と `SECRET_KEY`）。

### 5. 起動する

```bash
bun run dev          # ブラウザで開く
bun run tauri dev    # デスクトップアプリとして開く
```

### テスト

[CLAUDE.md](CLAUDE.md) の「テスト」を見る。テストは `bun run test`（`bun test` は使わない）。
