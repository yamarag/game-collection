# game-collection

手持ちのゲームソフトとゲーム機を管理するアプリ。家ではPC（Mac・Windows）で整理し、買い物中はiPhoneで「持っているか」を確かめる。

いまは基盤（P0）、データとログイン（P1）、一覧と詳細（P2）、中継役（P3）まで。設計と実装計画に沿って、画面を順に作っている。

- 設計書：[docs/superpowers/specs/2026-11-30-game-collection-design.md](docs/superpowers/specs/2026-11-30-game-collection-design.md)
- 実装のロードマップ：[docs/superpowers/plans/2026-11-30-game-collection-roadmap.md](docs/superpowers/plans/2026-11-30-game-collection-roadmap.md)
- 最初の実装計画（P0 基盤・P1 データとログイン）：[docs/superpowers/plans/2026-11-30-game-collection-p0-p1-foundation-auth.md](docs/superpowers/plans/2026-11-30-game-collection-p0-p1-foundation-auth.md)
- 中継役の実装計画（P3。中継役の API の形もここ）：[docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md](docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md)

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
- `VITE_RELAY_URL`：中継役の URL。手元で中継役を動かすなら `http://localhost:8787`（下の「中継役」）。空でも動くが、登録画面で取得元を探せず、画像も付けられない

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

## 中継役（Cloudflare Workers）

秘密のキーを使う処理（取得元への問い合わせ、R2 の画像、毎日のバックアップ）は `relay/` の中継役が行う。API の形は [P3 の実装計画](docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md) の「Interfaces」にある。

### 手元で動かす

```bash
cp relay/.dev.vars.example relay/.dev.vars   # 値を入れる。relay/.dev.vars はコミットしない
bun run --cwd relay dev                      # http://localhost:8787
```

画面から使うときは、`.env.local` の `VITE_RELAY_URL` を `http://localhost:8787` にする。

`relay/.dev.vars` に入れるもの（見本のコメントにも書いてある）：

- `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`：手元は `supabase status -o env` の `API_URL`、`PUBLISHABLE_KEY`、`SECRET_KEY`
- `BACKUP_ENCRYPTION_KEY`：`openssl rand -base64 32` で作る。**本番の鍵はパスワード管理ソフトにも保存する**（なくすとバックアップを戻せない）
- `IMAGE_SIGNING_KEY`：`openssl rand -base64 32` で作る
- 楽天：[楽天ウェブサービス](https://webservice.rakuten.co.jp/)でアプリを登録し、アプリIDとアクセスキーを `RAKUTEN_APPLICATION_ID`・`RAKUTEN_ACCESS_KEY` に入れる。サイトの登録が必要なアプリでは `RAKUTEN_REFERER` にその URL を入れる
- Yahoo!：[Yahoo!デベロッパーネットワーク](https://developer.yahoo.co.jp/)でアプリケーションを登録し、Client ID を `YAHOO_CLIENT_ID` に入れる
- IGDB：[Twitch の開発者コンソール](https://dev.twitch.tv/console)でアプリを登録し、Client ID と Client Secret を `IGDB_CLIENT_ID`・`IGDB_CLIENT_SECRET` に入れる

取得元のキーがなければ、その取得元は飛ばされる（中継役は止まらない）。キーを入れたら、取得元に実際に問い合わせて確かめられる（CI では動かさない）。

```bash
bun run --cwd relay check:sources -- --jan 4902370550733
bun run --cwd relay check:sources -- --title "ゼルダの伝説"
```

本番の R2 のバケット（`game-collection-images`、`game-collection-data`）の作成、秘密設定（`wrangler secret put`）、公開は P8 で行う。

### バックアップから戻す

中継役は毎日 3:00（日本時間）に、全表の全行を暗号化して R2 の `game-collection-data` に置く（直近7日分、4週分、12か月分）。戻すときは次の手順で行う。

1. `relay/` で、戻したい日のファイルを取り出す：`bunx wrangler r2 object get game-collection-data/backups/daily/<YYYY-MM-DD>.json.gz.enc --remote --file backup.json.gz.enc`（週の分は `backups/weekly/`、月の分は `backups/monthly/<YYYY-MM>.json.gz.enc`）
2. `.env.local` に `SUPABASE_URL`・`SUPABASE_SECRET_KEY`（戻す先）と `BACKUP_ENCRYPTION_KEY`（中継役と同じ鍵）を入れる
3. Supabase を作り直したなどでアカウントがなくなったときは、バックアップと同じユーザーIDでアカウントを作り直す：`bun run user:create <メールアドレス> --id <元のユーザーID>`。画像は R2 の「ユーザーID/画像のキー」に置いてあり、ID が変わると表示できなくなるため。アカウントがないまま次の手順を実行すると、スクリプトがバックアップの元のユーザーIDと、このコマンドを表示する
4. `bun run backup:restore -- --file backup.json.gz.enc --owner-email <メールアドレス>`。戻す先のアカウントにデータがあるとき（作ったばかりのアカウントにも初期の機種と設定がある）は `--replace` を付けると、そのアカウントの行を消してから戻す。バックアップと違う ID のアカウントへ戻すと画像を引き継げないので、スクリプトは断る。画像なしでよいときだけ `--without-images` を付ける（画像の列は空になり、写真の行は戻らない）。同じ Supabase に元のアカウントの行が残っているときは、主キーが重なるので、何も消さずに断る

画像は R2 にそのまま残っているが、参照されなくなってから30日たった画像は消えている。
