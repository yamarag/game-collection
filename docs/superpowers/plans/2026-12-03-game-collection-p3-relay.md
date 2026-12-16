# ゲーム管理アプリ P3（中継役）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cloudflare Workers の中継役に、ログイン確認、取得元（楽天・Yahoo!・IGDB）への問い合わせ、画像URLの安全な取り込み、R2 への画像保存（上限つき）と期限つき署名URL、1日1回の定期実行（Supabase への定期アクセス・暗号化バックアップ・画像の30日後削除）を載せ、バックアップから戻すスクリプトを用意する。中継役は単体で動き、テストは外部につながずに通る。

**Architecture:** `relay/src/index.ts` は環境変数から依存（取得元、R2、Supabase への接続、時計）を組み立てて `createApp(deps)` と `scheduled` に渡すだけにする。各機能は依存を引数で受け取る小さなモジュールにし、テストでは偽の `fetch` と miniflare の R2 を渡す。ログイン確認は Supabase の `GET /auth/v1/user` にトークンを渡して確かめる（ログアウト済みのセッションも拒否される）。バックアップの暗号化と戻しのコードは Workers と Node/Bun の両方で動く Web 標準の API（`crypto.subtle`、`CompressionStream`）だけで書き、戻しのスクリプトから同じコードを使う。

**Tech Stack:** Hono、Cloudflare Workers（R2、Cron Triggers）、`@cloudflare/vitest-plugin`、Web Crypto（AES-256-GCM、HMAC-SHA256）、Supabase の REST（PostgREST）と Auth、Bun（戻しのスクリプト）、Vitest（結合テストは手元の Supabase）

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「外部情報の取得と中継役」「バックアップ」「画像」「アクセス制御」）。全体の順番は `2026-11-30-game-collection-roadmap.md` の P3。

## 着手前に確認したこと（2026-12-03 に確定）

設計書で「実装時に相談して決める」とした項目のうち、P3 で必要なもの。

1. **一覧用の小さい画像は端末側で作る**（持ち主が選択）。Workers の無料プランは1回の処理の CPU 時間が10ミリ秒で、中継役の中での縮小は難しいため。画面（P4）が元画像（長辺1280px・JPEG）と小さい画像（長辺400px・JPEG）を作り、中継役は2つを受け取って保存する。URL からの取り込みは、中継役が安全確認をしてから画像の中身を返し、端末が縮小して保存する
2. **R2 の画像は期限つき署名URLで表示する**（持ち主が選択）。ログイン済みの画面が中継役に署名URLを頼み、中継役が期限（1〜2時間）つきの URL を返す。`<img>` にそのまま使え、ブラウザのキャッシュも効く
3. **バックアップ失敗は、アプリに警告を出す形で知らせる**（持ち主が選択）。中継役が最後の結果を記録し、`GET /backups/status` で返す。警告の表示は画面側（P7 の設定画面など）で行う。外部のサービスは使わない
4. **バックアップの暗号化は AES-256-GCM、鍵は32バイトのランダムな値**（持ち主が選択）。鍵は Cloudflare の秘密設定と、持ち主のパスワード管理ソフトの両方に置く。戻すときは手元の `.env.local` に入れる
5. **書き出し形式**：全表の全行を1つの JSON（`{ version: 1, createdAt, tables: { <表名>: 行の配列 } }`）にし、gzip で縮めてから暗号化する。ファイルは先頭に `GCB1`（4バイト）、続けて IV（12バイト）、残りが暗号文。`GCB1` は追加認証データにも使う
6. **ログイン確認**：`Authorization: Bearer <アクセストークン>` を Supabase の `GET /auth/v1/user` に渡して確かめる。手元の Supabase で、ログアウト後のトークンが `403 session_not_found` で拒否されることを確認済み（自動ログアウトでサーバー側のセッションを終わらせると、中継役も使えなくなる）
7. **画像の30日後削除は、参照されなくなった画像を消す方式**にする。画面からの削除の依頼は受けない。毎日のバックアップで読んだ全行から、画像を参照している列（`works.cover_image_key`、`editions.image_key`、`console_models.image_key`、`photos.image_key`）を集め、どこからも参照されない画像を「参照されなくなった日」とともに記録し、30日たったら消す。途中で参照が戻れば記録から外す。行を消しても、30日以内にバックアップから戻せば画像も戻る
8. **保存量の記録**：R2 の状態用ファイル（`state/usage.json`）に合計バイト数を持ち、アップロードのたびに足し、毎日の定期実行で R2 の一覧から数え直す。上限は 8,000,000,000 バイト（8GB）。新しい表は作らない（P2 と共有するのは P1 のテーブル定義だけのため）
9. **取得元の機種名と商品名を整える処理**：中継役は、取得元の機種名や商品名から機種マスターの初期値（`scripts/lib/default-platforms.ts`）の名前を推測して `platformName` に入れる（わからなければ `null`）。元の文字列は `rawPlatform` に残す。利用者ごとの機種マスターへの対応づけは画面側（P4）で行う。商品名は、Yahoo! のお店ごとの飾り（【】で囲んだ宣伝文句、「新品」「送料無料」など）を取り除く
10. **取得元の優先順**：画面が `sources` パラメータで渡す（P4 は `user_settings.source_priority` を読んで渡す）。なければ `rakuten,yahoo,igdb`。JAN の検索に対応しない IGDB は飛ばす
11. **R2 のバケットは2つ**：画像用（バインディング `IMAGES`）と、バックアップ・状態用（バインディング `DATA`）。画像の削除処理がバックアップに触れないよう分ける
12. **定期実行は毎日 3:00（日本時間）**＝ cron `0 18 * * *`（UTC）
13. **取得元の確認結果**（2026-12-03）
    - 楽天：新しいエンドポイントは `https://openapi.rakuten.co.jp/services/api/BooksGame/Search/20170404`。`applicationId` と `accessKey` の両方が要る（実際に呼んで、片方がないと `400`、鍵が違うと `403 Invalid Access Key` が返ることを確認）。エラーは `{"errors":{"errorCode":<数>,"errorMessage":"..."}}`。1秒に1回まで。楽天の新しいアプリでは Referer／Origin が要る場合があるので、`RAKUTEN_REFERER` を設定したときだけ両方のヘッダーを付ける。ドキュメントのページは確認時に 503 で読めなかったので、応答の項目は 2017-04-04 版の `formatVersion=2`（`Items` の配列に `title`・`hardware`・`jan`・`itemUrl`・`largeImageUrl`・`mediumImageUrl`）を前提にし、本物の鍵での確認（Task 10）で確かめる
    - Yahoo!：`GET https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch`。`appid`（Client ID）をクエリで渡す。`jan_code`、`query`、`results`（既定20）、`image_size`（600 など）。応答は `hits[]` の `name`・`janCode`（空文字のことがある）・`code`・`url`・`image.medium`・`exImage.url`。1秒に1回まで、超えると `429`
    - IGDB：`POST https://api.igdb.com/v4/games`（ヘッダー `Client-ID` と `Authorization: Bearer <トークン>`、本文は Apicalypse）。トークンは `POST https://id.twitch.tv/oauth2/token`（`client_credentials`）。画像は `https://images.igdb.com/igdb/image/upload/t_cover_big/<image_id>.jpg`。非営利なら無料
    - クレジット表記（画面側の仕事。P4 で候補を出す画面の下部に置く）：Yahoo! は「Webサービス by Yahoo! JAPAN」を `https://developer.yahoo.co.jp/sitemap/` へのリンクで表示する（指定の HTML を変えない）。楽天は楽天ウェブサービスのクレジット表記を、IGDB は出典の表示を、P4 の計画で各社の規定を確かめてから入れる

## Global Constraints

- 秘密のキー（Supabase の秘密キー、楽天・Yahoo!・IGDB のキー、バックアップの鍵、署名の鍵）は、手元の `relay/.dev.vars`（コミットしない）と Cloudflare の秘密設定にだけ置く。リポジトリには値が空の見本 `relay/.dev.vars.example` だけを置く
- 画面側（ブラウザや PC 版）にキーを渡さない。秘密のキーを使う処理はすべて中継役を通る
- 中継役のどの仕事も、Supabase のログイン情報が付いていて本人であることを確かめてから動く（定期実行と `GET /health`、署名URLでの画像の読み出しを除く。署名URLは、ログイン済みの利用者にだけ発行する）
- R2 の画像は公開しない。他のアカウントの画像は読めない（パスに所有者の ID を含め、署名でも確かめる）
- 取得元の自動の順番：JAN は「楽天→Yahoo!」、タイトルは「楽天→Yahoo!→IGDB」。見つかった時点で止める
- 画像URLの取り込みは、http/https であること、画像であること、一定サイズ以下であること、内部のアドレスでないことを確かめる
- R2 の保存量が上限（8GB）を超えるアップロードは断る
- バックアップは毎日。直近7日分、4週分（週の初め）、12か月分（月の初め）を残し、古いものを消す。R2 の非公開の場所に暗号化して置く
- 画像は参照されなくなってから30日後に本当に消す
- テストは外部につながずに通る（取得元・DNS・Supabase は偽物を渡す。結合テストだけ手元の Supabase に接続する）
- テストは `bun run test`（中継役は `bun run --cwd relay test --run`）。`bun test` は使わない
- エラーの応答は `{ "error": { "code": "<英字の識別子>", "message": "<日本語の説明>" } }`
- 公開リポジトリ。接続情報や秘密情報はコミットしない。コミットは公開用アドレスで行う
- P1 のテーブル定義は変えない。新しいマイグレーションは作らない

## Review Focus

1. iPhone の日本語キーボードで打った JAN：`"４９０２３７０５４８４９５"`（全角）や `"4902370-548495"`、前後の空白は、半角の13桁に直して検索されるべき → Task 2 の `normalizeJan` と Task 4 のルートにテスト
2. Yahoo! で同じ JAN の商品が何十ものお店から返る：候補は JAN ごとに1つにまとまるべき → Task 3 にテスト
3. 外部のURLが内部のアドレス（`http://169.254.169.254/` など）へリダイレクトする：リダイレクト先も確かめて断るべき → Task 5 にテスト
4. 定期実行で Supabase からの読み出しに失敗した日：画像の削除処理は動かず（動くとすべての画像が「参照なし」になる）、バックアップの失敗が記録されるべき → Task 8 にテスト
5. 署名URLの所有者の部分や期限を書き換える、期限が切れた URL を使う：`403` で断るべき → Task 6 にテスト

---

## Interfaces（P4・P6・P7 が使う中継役の API）

中継役の URL は、手元では `wrangler dev` の `http://localhost:8787`、本番は P8 で決める。画面は環境変数 `VITE_RELAY_URL` で受け取る（P4 で足す。中継役の URL は秘密ではない）。応答の型は `relay/src/api-types.ts` に置き、画面からは `import type` で使う。

**共通**

- 認証：`Authorization: Bearer <Supabase のアクセストークン>`（`supabase.auth.getSession()` の `access_token`）。ない・期限切れ・ログアウト済みは `401 {"error":{"code":"unauthorized",...}}`
- CORS：`ALLOWED_ORIGINS`（カンマ区切り）に入っている Origin だけ許可する。手元の既定は `http://localhost:5173,tauri://localhost,http://tauri.localhost`
- エラー：`{ "error": { "code": string, "message": string } }`
- どの API でも返りうるエラー：`503 auth_unavailable`（Supabase に問い合わせられず、ログインを確かめられない。少し待って再試行する）、`404 not_found`（知らないパス）、`500 internal_error`（中継役の中の失敗）

| メソッドとパス | 認証 | 要求 | 成功時の応答 | 主なエラー |
| --- | --- | --- | --- | --- |
| `GET /health` | なし | なし | `200 {"ok":true}` | なし |
| `GET /lookup` | 要 | クエリ：`jan`（8桁か13桁。全角・ハイフン・空白は直す）または `title`（1〜100文字）。`platform`（機種マスターの名前。一致する候補を先に並べるだけで、絞り込みはしない）、`sources`（`rakuten,yahoo,igdb` の並び。省略時はこの順）、`all=1`（見つかっても止めず、指定した取得元をすべて試す） | `200 LookupResponse` | `400 invalid_query` |
| `POST /images/fetch` | 要 | JSON `{ "url": string }` | `200` 画像の中身（`Content-Type` は `image/jpeg`・`image/png`・`image/webp`・`image/gif` のどれか） | `422 invalid_url`・`blocked_address`・`not_image`・`too_large`（10 MiB 超）・`fetch_failed` |
| `POST /images` | 要 | `multipart/form-data`：`original`（2 MiB まで）と `thumb`（256 KiB まで）。どちらも JPEG・PNG・WebP のどれか | `201 {"imageKey": string}` | `400 invalid_image`、`413 too_large`、`507 storage_full` |
| `POST /images/sign` | 要 | JSON `{ "imageKeys": string[] }`（1〜200件） | `200 SignResponse` | `400 invalid_request` |
| `GET /images/:ownerId/:imageKey/:variant` | 署名 | `variant` は `original` か `thumb`。クエリ `exp`（UNIX秒）と `sig` | `200` 画像（`Cache-Control: private, max-age=<期限までの秒>`） | `403 invalid_signature`（署名違い・期限切れ）、`404 not_found` |
| `GET /backups/status` | 要 | なし | `200 BackupStatus` | なし |

```ts
// relay/src/api-types.ts（画面と共有する型）
export type SourceId = "rakuten" | "yahoo" | "igdb";

export interface Candidate {
  source: SourceId;
  sourceRef: string; // 楽天：JAN（なければ itemUrl）、Yahoo!：code、IGDB：ゲームのID。editions.source_ref に入れる
  title: string; // 整えた商品名。お店の飾りは除き、版の目印の括弧は【初回限定版】の形で残す
  rawTitle: string; // 取得元のままの商品名
  platformName: string | null; // 機種マスターの初期値の名前（例 "Nintendo Switch"）。推測できなければ null
  rawPlatform: string | null; // 取得元のままの機種名
  jan: string | null; // 8桁か13桁
  imageUrl: string | null; // 取得元の画像URL。保存するときは POST /images/fetch で取り込む
  itemUrl: string | null; // 取得元の商品ページ
}

export type AttemptStatus =
  | "found" // 候補あり
  | "empty" // 候補なし
  | "unsupported" // その検索方法に対応しない（IGDB の JAN 検索）
  | "not_configured" // 中継役にキーが設定されていない
  | "rate_limited" // 取得元の回数制限
  | "error"; // そのほかの失敗（通信、想定外の応答）

export interface LookupAttempt {
  source: SourceId;
  status: AttemptStatus;
}

export interface LookupResponse {
  candidates: Candidate[]; // 取得元の順。platform に一致するものを先に並べる
  attempts: LookupAttempt[]; // 実際に試した順。止めた後の取得元は含めない
}

export interface SignResponse {
  expiresAt: string; // ISO 8601
  urls: Record<string, { original: string; thumb: string }>; // キーは imageKey。値は絶対URL
}

export interface BackupStatus {
  lastSuccessAt: string | null; // ISO 8601
  lastFailureAt: string | null;
  lastError: string | null; // 失敗の理由（秘密情報は含めない）
  needsAttention: boolean; // 最後の成功から26時間以上たった、または最後の結果が失敗。画面はこれが true なら警告を出す
}
```

**画面側（P4）の使い方**

- 登録：`GET /lookup` で候補を出す。「他の取得元で探す」は `sources=<選んだ取得元>` で呼ぶ
- 画像の保存：取得元の画像やURLは `POST /images/fetch` で中身を受け取り、端末で元画像（長辺1280px・JPEG）と小さい画像（長辺400px・JPEG）を作って `POST /images` に送る。ファイルや撮影した写真も同じ。返った `imageKey` を `works.cover_image_key`・`editions.image_key`・`console_models.image_key`・`photos.image_key` に入れる
- 画像の表示：表示する `imageKey` をまとめて `POST /images/sign` に送り、返った URL を `<img src>` に使う。`expiresAt` の前に取り直す。画像を消すときは行を消すだけでよい（30日後に中継役が消す）
- 取り込み（P6）：取得元の回数制限（1秒に1回）に合わせ、`GET /lookup` は1秒以上あけて順に呼ぶ。`rate_limited` が返ったら待ってから同じ行をやり直す

**R2 の中身（中継役の内部。画面は直接触らない）**

| バケット（バインディング） | キー | 中身 |
| --- | --- | --- |
| `IMAGES` | `images/<ownerId>/<imageKey>/original`、`.../thumb` | 画像。`httpMetadata.contentType` に形式 |
| `DATA` | `backups/daily/<YYYY-MM-DD>.json.gz.enc` | 毎日のバックアップ（日付は日本時間） |
| `DATA` | `backups/weekly/<その週の月曜の YYYY-MM-DD>.json.gz.enc` | その週で最初に成功したバックアップ |
| `DATA` | `backups/monthly/<YYYY-MM>.json.gz.enc` | その月で最初に成功したバックアップ |
| `DATA` | `state/usage.json` | `{ "bytes": number, "countedAt": string }` |
| `DATA` | `state/image-orphans.json` | `{ "<ownerId>/<imageKey>": "<参照されなくなった日時 ISO>" }` |
| `DATA` | `state/backup-status.json` | `{ lastSuccessAt, lastFailureAt, lastError }` |
| `DATA` | `state/igdb-token.json` | `{ "accessToken": string, "expiresAt": string }` |

**中継役の設定（`relay/.dev.vars.example` と `wrangler.toml`）**

| 名前 | 種類 | 内容 |
| --- | --- | --- |
| `SUPABASE_URL` | 変数 | Supabase の URL（手元は `http://127.0.0.1:54321`） |
| `SUPABASE_PUBLISHABLE_KEY` | 変数 | 公開用キー（ログイン確認で `apikey` に使う） |
| `ALLOWED_ORIGINS` | 変数 | CORS で許可する Origin（カンマ区切り） |
| `IMAGE_STORAGE_LIMIT_BYTES` | 変数 | 既定 `8000000000` |
| `SUPABASE_SECRET_KEY` | 秘密 | バックアップで全行を読む |
| `BACKUP_ENCRYPTION_KEY` | 秘密 | 32バイトを base64 にしたもの（`openssl rand -base64 32`） |
| `IMAGE_SIGNING_KEY` | 秘密 | 署名URLの鍵（`openssl rand -base64 32`） |
| `RAKUTEN_APPLICATION_ID`、`RAKUTEN_ACCESS_KEY` | 秘密 | 楽天ウェブサービス |
| `RAKUTEN_REFERER` | 変数（任意） | 楽天のアプリに登録したサイトの URL。設定したときだけ Referer／Origin を付ける |
| `YAHOO_CLIENT_ID` | 秘密 | Yahoo! の Client ID |
| `IGDB_CLIENT_ID`、`IGDB_CLIENT_SECRET` | 秘密 | Twitch の開発者アプリ |

取得元のキーがないときは、その取得元を `not_configured` として飛ばす（中継役は止まらない）。`SUPABASE_SECRET_KEY` か `BACKUP_ENCRYPTION_KEY` がないときは、バックアップを失敗として記録する。

---

## ファイル構成

```
relay/
  wrangler.toml                 R2 の2つのバインディング、cron、変数
  vitest.config.ts              テスト用の偽の設定値、外部への通信の禁止
  .dev.vars.example             設定の見本（値は空）
  src/
    index.ts                    環境変数から依存を組み立てて fetch と scheduled を出す
    env.ts                      RelayEnv（バインディング・変数・秘密の型）
    deps.ts                     createDeps(env)：本物の依存の組み立て
    app.ts                      createApp(deps)：ルートの登録、CORS、エラーの形
    api-types.ts                画面と共有する型（上の Interfaces）
    http.ts                     jsonError(c, status, code, message)
    auth.ts                     verifyUser、requireUser ミドルウェア
    sources/types.ts            SourceAdapter、LookupQuery、SourceError
    sources/normalize.ts        normalizeJan、normalizeTitleQuery、cleanProductTitle、guessPlatform
    sources/rakuten.ts, yahoo.ts, igdb.ts   取得元ごとの処理
    sources/lookup.ts           優先順に問い合わせる
    routes/lookup.ts            GET /lookup
    images/sniff.ts             先頭のバイトで画像の形式を判定
    images/address.ts           URL と IP アドレスの確認
    images/dns.ts               DNS over HTTPS で名前を引く
    images/safe-fetch.ts        安全確認つきの画像の取得
    images/store.ts             R2 への保存・読み出し・キーの形
    images/usage.ts             保存量の記録
    images/signing.ts           署名URLの作成と確認
    images/gc.ts                参照されない画像の削除
    routes/images.ts            /images 以下
    backup/tables.ts            表の一覧（戻す順）と画像の列
    backup/supabase-rest.ts     全行の読み出し（ページ送り）
    backup/crypto.ts            gzip＋AES-256-GCM の暗号化と復号
    backup/retention.ts         保存先のキーと、消すキーの判定
    backup/status.ts            結果の記録と BackupStatus
    backup/run.ts               バックアップ1回分
    routes/backups.ts           GET /backups/status
    scheduled.ts                毎日の定期実行
  scripts/check-sources.ts      本物のキーで取得元を確かめる（手動。CI では動かさない）
  test/                         *.test.ts と fixtures/（取得元の応答の見本）
scripts/
  restore-backup.ts             バックアップから戻す（bun run backup:restore）
  lib/restore.ts                戻す処理の本体
tests/integration/
  relay-auth.test.ts            手元の Supabase のトークンでログイン確認
  backup-restore.test.ts        書き出し→暗号化→復号→戻す
```

---

### Task 1: 中継役の骨組みとログイン確認

**Files:**
- Create: `relay/src/env.ts`, `relay/src/deps.ts`, `relay/src/app.ts`, `relay/src/http.ts`, `relay/src/auth.ts`, `relay/src/api-types.ts`, `relay/.dev.vars.example`, `relay/test/helpers.ts`
- Modify: `relay/src/index.ts`, `relay/wrangler.toml`, `relay/vitest.config.ts`, `relay/tsconfig.json`（テストの型）
- Test: `relay/test/auth.test.ts`, `relay/test/app.test.ts`, `relay/test/health.test.ts`（そのまま通ること）, `tests/integration/relay-auth.test.ts`

**Interfaces:**
- Produces:
  - `interface RelayEnv`（`env.ts`）：`IMAGES: R2Bucket`、`DATA: R2Bucket`、上の設定表の名前すべて（任意のものは `?`）
  - `interface AppDeps`（`app.ts`）：`verifyUser(token: string): Promise<AuthUser | null>`、`now(): Date`、`allowedOrigins: string[]`、`images: R2Bucket`、`data: R2Bucket`、`imageSigningKey: string`、`imageStorageLimitBytes: number`。後のタスクがここに項目を足す（Task 4 で `sources: SourceAdapter[]`、Task 5 で `safeFetchImage: (url: string) => Promise<FetchedImage>`）
  - `createApp(deps: AppDeps): Hono<{ Variables: { user: AuthUser } }>`
  - `interface AuthUser { id: string }`
  - `verifyUser(token: string, opts: { supabaseUrl: string; publishableKey: string; fetch: typeof fetch }): Promise<AuthUser | null>`：`GET <supabaseUrl>/auth/v1/user` に `apikey` と `Authorization: Bearer` を付けて呼び、200 なら `{ id }`、401・403 なら `null`、それ以外（500、通信失敗）は例外
  - `requireUser`：Hono のミドルウェア。`Authorization: Bearer` がなければ・`verifyUser` が `null` なら `401 unauthorized`。成功したら `c.set("user", user)`
  - `jsonError(c: Context, status: ContentfulStatusCode, code: string, message: string): Response`
  - `relay/test/helpers.ts`：`fakeFetch(routes: Record<string, (req: Request) => Response | Promise<Response>>)`（URL の前方一致で応答を返し、一致しなければ例外）、`testDeps(overrides?: Partial<AppDeps>): AppDeps`（`env.IMAGES`・`env.DATA` と、トークン `"valid-token"` だけを `{ id: "user-a" }`、`"valid-token-b"` を `{ id: "user-b" }` とする偽の `verifyUser`）、`authHeaders(token = "valid-token")`

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/auth.test.ts
test("200 なら利用者の id を返す", async () => {
  const fetch = fakeFetch({
    "https://sb.test/auth/v1/user": (req) => {
      expect(req.headers.get("apikey")).toBe("pk");
      expect(req.headers.get("authorization")).toBe("Bearer tok");
      return Response.json({ id: "u1", email: "x@example.com" });
    },
  });
  expect(await verifyUser("tok", { supabaseUrl: "https://sb.test", publishableKey: "pk", fetch })).toEqual({ id: "u1" });
});
test("401 と 403（ログアウト済み）は null", ...); // 両方の status で null
test("500 は例外にする（ログインできない扱いにしない）", ...); // rejects.toThrow()

// relay/test/app.test.ts
test("トークンがないと 401", async () => {
  const app = createApp(testDeps());
  const res = await app.request("/backups/status", {}, env);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: { code: "unauthorized", message: expect.any(String) } });
});
test("知らないトークンは 401", ...);
test("許可した Origin には CORS のヘッダーを返し、ほかには返さない", async () => {
  // OPTIONS /lookup に Origin: http://localhost:5173 → access-control-allow-origin がその値
  // Origin: https://evil.test → ヘッダーなし
  // 許可するヘッダーに authorization と content-type を含む
});
```

`app.test.ts` の 401 の確認は `/backups/status` が Task 7 でできるまで、`app.ts` に仮のルートを置かず、`requireUser` を付けたテスト用のルートを `createApp` の後に足して確かめてよい。

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run`
Expected: FAIL（`verifyUser`・`createApp` がない）

- [ ] **Step 3: 骨組みを実装する**

- `wrangler.toml`：`[[r2_buckets]]` を2つ（`binding = "IMAGES"`・`bucket_name = "game-collection-images"`、`binding = "DATA"`・`bucket_name = "game-collection-data"`）、`[triggers] crons = ["0 18 * * *"]`、`[vars]` に `ALLOWED_ORIGINS = "http://localhost:5173,tauri://localhost,http://tauri.localhost"` と `IMAGE_STORAGE_LIMIT_BYTES = "8000000000"`
- `vitest.config.ts`：`cloudflareTest` の miniflare の設定で、テスト用の偽の値（`IMAGE_SIGNING_KEY` などすべての秘密と `SUPABASE_URL = "https://supabase.test"`）を渡し、外部への通信（`outboundService`）はすべて例外にする
- `index.ts`：`export default { fetch: (req, env, ctx) => createApp(createDeps(env)).fetch(req, env, ctx), scheduled: ... }`（`scheduled` は Task 8 まで何もしない）
- `deps.ts`：`createDeps(env: RelayEnv): AppDeps`。本物の `fetch` と `verifyUser` を組み立てる
- `.dev.vars.example`：設定表の名前を値なしで並べ、それぞれの入れ方を1行のコメントで書く
- CORS は `hono/cors`。`allowHeaders: ["authorization", "content-type"]`、`allowMethods: ["GET", "POST", "OPTIONS"]`、`maxAge: 600`

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: 結合テストを書く（手元の Supabase の本物のトークン）**

```ts
// tests/integration/relay-auth.test.ts
// helpers.ts の adminClient でユーザーを作り、signedInClient でログインしてトークンを得る
test("ログイン中のトークンは利用者の id になる", async () => {
  expect(await verifyUser(token, { supabaseUrl: url, publishableKey, fetch })).toEqual({ id: userId });
});
test("ログアウトした後のトークンは null", ...); // client.auth.signOut() の後
test("でたらめな文字列と公開用キーそのものは null", ...);
```

Run: `bun run test:integration tests/integration/relay-auth.test.ts`
Expected: PASS（手元の Supabase が起動していること。ポートがぶつかって起動できないときは持ち主に知らせる）

- [ ] **Step 6: Commit**

```bash
git add relay tests/integration/relay-auth.test.ts
git commit -m "feat(relay): add app skeleton, CORS and Supabase login check"
```

### Task 2: 取得元の共通の形と、検索語・商品名・機種名を整える処理

**Files:**
- Create: `relay/src/sources/types.ts`, `relay/src/sources/normalize.ts`
- Test: `relay/test/normalize.test.ts`

**Interfaces:**
- Produces:
  - `type LookupQuery = { kind: "jan"; jan: string } | { kind: "title"; title: string }`
  - `interface SourceContext { fetch: typeof fetch; data: R2Bucket; now(): Date }`
  - `interface SourceAdapter { id: SourceId; configured: boolean; supports(query: LookupQuery): boolean; search(query: LookupQuery, ctx: SourceContext): Promise<Candidate[]> }`
  - `class SourceError extends Error { constructor(readonly kind: "rate_limited" | "error", message: string) }`
  - `normalizeJan(input: string): string | null`：NFKC で半角にし、空白とハイフン（`-`、`ー`、`‐`、`−`）を取り除き、8桁か13桁の数字なら返す。それ以外は `null`
  - `normalizeTitleQuery(input: string): string | null`：NFKC＋前後の空白を除き、連続する空白を1つに。空なら・100文字を超えたら `null`
  - `cleanProductTitle(raw: string): string`：`【…】`・`［…］`・`[…]`・`《…》` で囲んだ部分と、「新品」「中古」「送料無料」「即日発送」「あす楽」「ポイント\d+倍」「(早期)?購入特典(付き)?」「特典(付き)?」「メール便」を取り除き、空白を整える。全部消えて空になるなら元の文字列を（前後の空白を除いて）返す。括弧の中が版の目印（`初回限定版`・`Deluxe Edition` など）なら、`【初回限定版】` の形で残す（イシュー #77。語の一覧は `relay/src/sources/editions.ts`、見分けは `editionLabel`）
  - `guessPlatform(text: string | null | undefined): string | null`：`DEFAULT_PLATFORMS` の `name` のどれかを返す。別名の表を長い順に照合する（例：`Switch2`・`Switch 2`・`スイッチ2` → `Nintendo Switch 2`、`Nintendo Switch`・`ニンテンドースイッチ`・`Switch` → `Nintendo Switch`、`PS5`・`PlayStation 5`・`PlayStation5` → `PlayStation 5`、`PS Vita`・`PSVita` → `PlayStation Vita`、`3DS` → `ニンテンドー3DS`、`Xbox Series X`・`Xbox Series S` → `Xbox Series X|S`、`Wii U`・`WiiU` → `Wii U`、`Steam` → `Steam（PC）`）。英字は大文字小文字を区別しない。`PS` や `DS` のように他の語の一部になりうる短い別名は、前後が英数字でないときだけ一致させる

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/normalize.test.ts
test.each([
  ["4902370548495", "4902370548495"],
  ["４９０２３７０５４８４９５", "4902370548495"],
  [" 4902370-548495 ", "4902370548495"],
  ["49023705", "49023705"],
  ["0123456789012", "0123456789012"],
])("normalizeJan(%s)", (input, expected) => expect(normalizeJan(input)).toBe(expected));
test.each(["490237054849", "49023705484951", "ABCDEFGHIJKLM", ""])("normalizeJan は %s を null にする", (v) =>
  expect(normalizeJan(v)).toBeNull());

test("normalizeTitleQuery は全角英数を半角に、空白を整える", () =>
  expect(normalizeTitleQuery("　ゼルダの伝説　ＢＯＴＷ  ")).toBe("ゼルダの伝説 BOTW"));
test("normalizeTitleQuery は空と101文字以上を null にする", ...);

test("cleanProductTitle はお店の飾りを取り除く", () => {
  expect(cleanProductTitle("【新品】【送料無料】ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch ポイント10倍"))
    .toBe("ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch");
  expect(cleanProductTitle("[PS5] グランツーリスモ7 早期購入特典付き")).toBe("グランツーリスモ7");
  expect(cleanProductTitle("【新品】")).toBe("【新品】");
});

test.each([
  ["Nintendo Switch", "Nintendo Switch"],
  ["Nintendo Switch 2", "Nintendo Switch 2"],
  ["【新品】マリオカート ワールド Switch2", "Nintendo Switch 2"],
  ["PS5", "PlayStation 5"],
  ["PS4ソフト", "PlayStation 4"],
  ["PSVita", "PlayStation Vita"],
  ["3DS", "ニンテンドー3DS"],
  ["Xbox Series X", "Xbox Series X|S"],
  ["WiiU", "Wii U"],
])("guessPlatform(%s)", (text, name) => expect(guessPlatform(text)).toBe(name));
test("guessPlatform は推測できなければ null", () => {
  expect(guessPlatform("DSLR カメラ用")).toBeNull(); // "DS" は単語の一部
  expect(guessPlatform("ボードゲーム")).toBeNull();
  expect(guessPlatform(null)).toBeNull();
});
test("guessPlatform が返す名前は、すべて機種マスターの初期値にある", () => {
  // normalize.ts が持つ別名の表の行き先が、DEFAULT_PLATFORMS（scripts/lib/default-platforms.ts）の name に含まれる
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/normalize.test.ts`
Expected: FAIL

- [ ] **Step 3: `types.ts` と `normalize.ts` を実装する**

別名の表は `normalize.ts` に置き、行き先の名前は `scripts/lib/default-platforms.ts` から読み込まずに文字列で持つ（中継役の束に手元のスクリプトを入れないため）。最後のテストで食い違いを防ぐ。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run test/normalize.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src/sources relay/test/normalize.test.ts
git commit -m "feat(relay): normalize JAN, titles and platform names from sources"
```

### Task 3: 楽天・Yahoo!・IGDB の処理

**Files:**
- Create: `relay/src/sources/rakuten.ts`, `relay/src/sources/yahoo.ts`, `relay/src/sources/igdb.ts`
- Create: `relay/test/fixtures/rakuten-jan.json`, `rakuten-title.json`, `yahoo-jan.json`, `yahoo-title.json`, `igdb-games.json`（取得元の応答の形に合わせて作った見本。実在の商品名でよいが、キーやトークンは入れない）
- Test: `relay/test/sources.test.ts`

**Interfaces:**
- Consumes: Task 2 の `SourceAdapter`・`SourceError`・`cleanProductTitle`・`guessPlatform`・`normalizeJan`
- Produces:
  - `createRakutenSource(cfg: { applicationId?: string; accessKey?: string; referer?: string }): SourceAdapter`
  - `createYahooSource(cfg: { clientId?: string }): SourceAdapter`
  - `createIgdbSource(cfg: { clientId?: string; clientSecret?: string }): SourceAdapter`
  - キーが欠けていれば `configured: false`。`search` は呼ばれない前提（呼ばれたら `SourceError("error")`）
  - 3つとも、取得元が `429` を返したら `SourceError("rate_limited")`、そのほかの失敗（5xx、JSON でない、通信失敗、8秒のタイムアウト）は `SourceError("error")`。キーを例外のメッセージに含めない

各取得元の決まり：

- **楽天**：`GET https://openapi.rakuten.co.jp/services/api/BooksGame/Search/20170404`、クエリ `format=json`・`formatVersion=2`・`applicationId`・`accessKey`・`hits=20`・`outOfStockFlag=1`、それに `jan` か `title`。`referer` があれば `Referer` と `Origin` に入れる。`404` は候補なし。候補は `Items` の各要素から：`title`→`rawTitle`（`title` は `cleanProductTitle`）、`hardware`→`rawPlatform`（`platformName` は `guessPlatform(hardware)`）、`jan`、`largeImageUrl`（なければ `mediumImageUrl`）→`imageUrl`、`itemUrl`。`sourceRef` は `jan`、なければ `itemUrl`
- **Yahoo!**：`GET https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch`、クエリ `appid`・`results=30`・`image_size=600`、それに `jan_code` か `query`。候補は `hits` の各要素から：`name`→`rawTitle`、`title` は `cleanProductTitle(name)`、`platformName` は `guessPlatform(name)`、`rawPlatform` は `null`、`janCode`（空文字は `null`）、`exImage.url`（なければ `image.medium`）、`url`、`sourceRef` は `code`。**同じ JAN の候補は最初の1つだけ残す**（JAN がないものは `code` で同じものを除く）。最大10件
- **IGDB**：JAN には対応しない（`supports` が `false`）。トークンは `DATA` の `state/igdb-token.json` から読み、ない・残り1日を切った・API が `401` を返したときは `POST https://id.twitch.tv/oauth2/token?client_id=…&client_secret=…&grant_type=client_credentials` で取り直して保存する（`401` での取り直しは1回だけ）。検索は `POST https://api.igdb.com/v4/games`、本文 `search "<title>"; fields name,cover.image_id,platforms.name; limit 10;`（`"` と `\` はエスケープする）。候補：`name`→`title`・`rawTitle`、`platforms` の名前をカンマでつないで `rawPlatform`、`platformName` は認識できた機種が1つだけならその名前、ほかは `null`、`jan` は `null`、`cover.image_id` から `https://images.igdb.com/igdb/image/upload/t_cover_big/<image_id>.jpg`、`itemUrl` は `null`、`sourceRef` はゲームの `id` の文字列

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/sources.test.ts（fakeFetch で取得元の応答を返す。ctx.data は env.DATA）
test("楽天：JAN で引くと、正しいクエリで呼び、候補に直す", async () => {
  // 要求の URL のクエリに applicationId・accessKey・jan・formatVersion=2 がある
  // 候補の title・platformName（"Nintendo Switch"）・jan・imageUrl・sourceRef を確かめる
});
test("楽天：referer を設定したときだけ Referer と Origin を付ける", ...);
test("楽天：404 は候補なし、429 は rate_limited、500 は error", ...);
test("楽天：エラーのメッセージにキーを含めない", async () => {
  // 500 の応答で SourceError を受け、message に applicationId・accessKey の値が含まれない
});
test("Yahoo!：同じ JAN の商品が何件あっても候補は1つ", async () => {
  // yahoo-jan.json は同じ janCode の hits を5件含む → candidates.length === 1
});
test("Yahoo!：janCode が空文字なら jan は null、code で重複を除く", ...);
test("Yahoo!：商品名の飾りを取り除き、商品名から機種を推測する", ...);
test("IGDB：JAN は対応しない", () => expect(igdb.supports({ kind: "jan", jan: "4902370548495" })).toBe(false));
test("IGDB：トークンがなければ取り直して DATA に保存し、検索で使う", ...);
test("IGDB：保存したトークンが有効ならトークンの取得を呼ばない", ...);
test("IGDB：401 なら1回だけトークンを取り直してやり直す", ...);
test("IGDB：タイトルの引用符をエスケープする", ...); // 本文に search "Tom \"Clancy\""; を含む
test("キーがなければ configured は false", ...); // 3つとも
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/sources.test.ts`
Expected: FAIL

- [ ] **Step 3: 3つの取得元を実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run test/sources.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src/sources relay/test/sources.test.ts relay/test/fixtures
git commit -m "feat(relay): add Rakuten, Yahoo! and IGDB source adapters"
```

### Task 4: 優先順の問い合わせと `GET /lookup`

**Files:**
- Create: `relay/src/sources/lookup.ts`, `relay/src/routes/lookup.ts`
- Modify: `relay/src/app.ts`, `relay/src/deps.ts`
- Test: `relay/test/lookup.test.ts`

**Interfaces:**
- Consumes: Task 2・3 の `SourceAdapter`、`normalizeJan`、`normalizeTitleQuery`
- Produces:
  - `lookup(query: LookupQuery, opts: { adapters: SourceAdapter[]; order: SourceId[]; all: boolean; platform?: string; ctx: SourceContext }): Promise<LookupResponse>`
  - `parseSources(value: string | undefined): SourceId[] | null`：省略なら `["rakuten", "yahoo", "igdb"]`、知らない名前があれば `null`、重複は最初だけ残す
  - `GET /lookup`（Interfaces の表のとおり）

決まり：`order` の順に、`supports` が `false` なら `unsupported`、`configured` が `false` なら `not_configured` を記録して次へ。`search` が候補を返せば `found`、空なら `empty`、`SourceError` はその `kind`、それ以外の例外は `error` を記録して次へ。`all` が `false` なら `found` で止める。`platform` があれば、`platformName` が一致する候補を先に（それぞれの中の順は保つ）並べる。`jan` と `title` が両方あれば `jan` を使う。

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/lookup.test.ts（偽の SourceAdapter を使う）
test("JAN は楽天→Yahoo! の順で、見つかった時点で止める", async () => {
  // 楽天が空、Yahoo! が候補あり、IGDB は呼ばれない
  expect(res.attempts).toEqual([
    { source: "rakuten", status: "empty" },
    { source: "yahoo", status: "found" },
  ]);
});
test("タイトルは楽天→Yahoo!→IGDB の順に試す", ...);
test("JAN では IGDB を unsupported として記録する", ...); // all=true のとき
test("キーのない取得元は not_configured で飛ばす", ...);
test("rate_limited や error でも次の取得元へ進む", ...);
test("sources の順を守る（yahoo,rakuten なら Yahoo! が先）", ...);
test("all=true なら見つかっても止めない", ...);
test("platform に一致する候補を先に並べ、ほかは消さない", ...);

// ルート（createApp(testDeps({ sources: [...] })) に app.request）
test("GET /lookup?jan=全角 は直した JAN で検索する", async () => {
  // jan=４９０２３７０５４８４９５ → 偽の取得元が受け取った query が { kind: "jan", jan: "4902370548495" }
});
test("jan も title もない、JAN の桁が違う、知らない sources は 400 invalid_query", ...);
test("ログインしていなければ 401", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/lookup.test.ts`
Expected: FAIL

- [ ] **Step 3: `lookup`・`parseSources`・ルートを実装し、`createDeps` で3つの取得元を `env` の値から作る**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src relay/test/lookup.test.ts
git commit -m "feat(relay): look up candidates in source priority order"
```

### Task 5: 画像URLの安全な取得（`POST /images/fetch`）

**Files:**
- Create: `relay/src/images/sniff.ts`, `relay/src/images/address.ts`, `relay/src/images/dns.ts`, `relay/src/images/safe-fetch.ts`, `relay/src/routes/images.ts`
- Modify: `relay/src/app.ts`, `relay/src/deps.ts`
- Test: `relay/test/address.test.ts`, `relay/test/safe-fetch.test.ts`, `relay/test/images-fetch.test.ts`

**Interfaces:**
- Produces:
  - `type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif"`
  - `sniffImageType(bytes: Uint8Array): ImageType | null`：JPEG `FF D8 FF`、PNG `89 50 4E 47 0D 0A 1A 0A`、GIF `GIF87a`/`GIF89a`、WebP `RIFF????WEBP`
  - `checkUrl(raw: string): { ok: true; url: URL } | { ok: false; code: "invalid_url" | "blocked_address" }`：`http:`・`https:` だけ。ユーザー名やパスワードを含む URL、80・443 以外のポートは `invalid_url`。ホスト名が `localhost`・`*.localhost`・`*.local`・`*.internal`、または IP アドレスの文字列で `isBlockedIp` に当たれば `blocked_address`
  - `isBlockedIp(ip: string): boolean`：IPv4 の `0.0.0.0/8`・`10.0.0.0/8`・`100.64.0.0/10`・`127.0.0.0/8`・`169.254.0.0/16`・`172.16.0.0/12`・`192.0.0.0/24`・`192.168.0.0/16`・`198.18.0.0/15`・`224.0.0.0/3`（マルチキャストと予約の残り）、IPv6 の `::`・`::1`・`fc00::/7`・`fe80::/10`・`ff00::/8`、IPv4 を埋め込んだ IPv6（`::ffff:a.b.c.d`）はその IPv4 で判定する
  - `resolveHost(host: string, fetch: typeof fetch): Promise<string[]>`：`https://cloudflare-dns.com/dns-query?name=<host>&type=A` と `type=AAAA` を `accept: application/dns-json` で引き、`Answer` の `type` が 1 と 28 の `data` を返す
  - `type FetchedImage = { bytes: Uint8Array; contentType: ImageType }`
  - `class ImageFetchError extends Error { constructor(readonly code: "invalid_url" | "blocked_address" | "not_image" | "too_large" | "fetch_failed") }`
  - `safeFetchImage(raw: string, opts: { fetch: typeof fetch; resolve: (host: string) => Promise<string[]>; maxBytes: number; maxRedirects: number }): Promise<FetchedImage>`：`checkUrl` → ホスト名なら `resolve` で引き、1つでも `isBlockedIp` に当たれば・1つも返らなければ断る → `redirect: "manual"`・8秒のタイムアウトで取得 → 3xx なら `Location` を元の URL に対して解決し、最初から確かめ直す（`maxRedirects` 回まで。超えたら `fetch_failed`）→ `Content-Length` が `maxBytes` を超えれば `too_large`、本文も読みながら数えて超えたら止めて `too_large` → `sniffImageType` で判定（`Content-Type` は信じない）
  - `POST /images/fetch`：`safeFetchImage`（`maxBytes` 10 MiB = 10,485,760、`maxRedirects` 3）の結果をそのまま返す。`ImageFetchError` は `422` とその `code`。本文が JSON でない・`url` がない文字列は `422 invalid_url`

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/address.test.ts
test.each(["http://127.0.0.1/a.png", "http://10.1.2.3/", "http://169.254.169.254/latest", "http://[::1]/",
  "http://[fd00::1]/", "http://[::ffff:192.168.0.1]/", "http://localhost/", "http://printer.local/",
  "http://2130706433/", "http://0x7f.0.0.1/"])("%s は blocked_address", (u) =>
  expect(checkUrl(u)).toEqual({ ok: false, code: "blocked_address" }));
test.each(["ftp://example.com/a.png", "file:///etc/passwd", "http://user:pw@example.com/", "http://example.com:8080/", "not a url"])(
  "%s は invalid_url", (u) => expect(checkUrl(u)).toEqual({ ok: false, code: "invalid_url" }));
test("公開のアドレスは通す", () => expect(checkUrl("https://thumbnail.image.rakuten.co.jp/a.jpg").ok).toBe(true));
test("sniffImageType は先頭のバイトで判定する", ...); // 4形式と、HTML の先頭が null

// relay/test/safe-fetch.test.ts（fetch と resolve は偽物）
test("公開のホストの画像を返す", ...);
test("名前が内部のアドレスに解決されたら blocked_address", ...); // resolve → ["10.0.0.5"]
test("公開のURLが内部のアドレスへリダイレクトしたら blocked_address", async () => {
  // https://example.com/a → 302 Location: http://169.254.169.254/latest/meta-data → 断る。2回目の fetch は呼ばれない
});
test("リダイレクトが4回続いたら fetch_failed", ...);
test("Content-Length が大きすぎれば本文を読まずに too_large", ...);
test("Content-Length がなくても、読んだ量が上限を超えたら too_large", ...);
test("Content-Type が image/png でも中身が HTML なら not_image", ...);
test("タイムアウトや通信の失敗は fetch_failed", ...);

// relay/test/images-fetch.test.ts（ルート）
test("POST /images/fetch は画像と Content-Type を返す", ...);
test("内部のアドレスは 422 blocked_address", ...);
test("ログインしていなければ 401", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/address.test.ts test/safe-fetch.test.ts test/images-fetch.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する。`createDeps` で `safeFetchImage` に本物の `fetch` と `resolveHost` を渡す**

IP アドレスの文字列の判定には、`new URL()` が整えた `hostname`（`2130706433` も `127.0.0.1` になる）を使う。IPv6 は角かっこを外してから判定する。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src relay/test
git commit -m "feat(relay): fetch images from URLs with address and size checks"
```

### Task 6: R2 への画像の保存・上限・署名URL

**Files:**
- Create: `relay/src/images/store.ts`, `relay/src/images/usage.ts`, `relay/src/images/signing.ts`
- Modify: `relay/src/routes/images.ts`, `relay/src/app.ts`, `relay/src/deps.ts`
- Test: `relay/test/signing.test.ts`, `relay/test/images-store.test.ts`

**Interfaces:**
- Consumes: Task 5 の `sniffImageType`
- Produces:
  - `type ImageVariant = "original" | "thumb"`
  - `imageObjectKey(ownerId: string, imageKey: string, variant: ImageVariant): string` → `images/<ownerId>/<imageKey>/<variant>`
  - `isImageKey(value: string): boolean`：UUID の形（小文字）だけ `true`
  - `putImage(bucket: R2Bucket, ownerId: string, files: Record<ImageVariant, { bytes: Uint8Array; contentType: ImageType }>): Promise<string>`：`crypto.randomUUID()` の `imageKey` で2つを保存し、`imageKey` を返す
  - `readUsage(data: R2Bucket): Promise<number>`、`addUsage(data: R2Bucket, bytes: number, now: Date): Promise<void>`、`writeUsage(data: R2Bucket, bytes: number, now: Date): Promise<void>`（`state/usage.json`）
  - `signImageUrl(opts: { baseUrl: string; ownerId: string; imageKey: string; variant: ImageVariant; exp: number; key: string }): Promise<string>`：`sig` は `<ownerId>/<imageKey>/<variant>/<exp>` の HMAC-SHA256 を base64url（`=` なし）にしたもの
  - `verifyImageSignature(opts: { ownerId: string; imageKey: string; variant: ImageVariant; exp: number; sig: string; key: string; now: Date }): Promise<boolean>`：期限切れ（`exp <= now`）なら `false`。比較は `crypto.subtle.verify` で行う
  - `signatureExpiry(now: Date): number`：次の正時に1時間を足した UNIX 秒（1〜2時間の期限。同じ1時間の中では同じ URL になり、キャッシュが効く）
  - ルート：`POST /images`、`POST /images/sign`、`GET /images/:ownerId/:imageKey/:variant`（Interfaces の表のとおり）

決まり：`POST /images` は `original`（2 MiB = 2,097,152 バイトまで）と `thumb`（256 KiB = 262,144 バイトまで）の両方が要り、形式は `sniffImageType` で JPEG・PNG・WebP のどれか（GIF は `400 invalid_image`）。`readUsage + 2つの合計 > imageStorageLimitBytes` なら保存せずに `507 storage_full`。保存したら `addUsage`。`POST /images/sign` は `isImageKey` でない値があれば `400`。署名URLの `baseUrl` は要求の URL の origin。`GET` は署名を確かめてから R2 を読み、`Content-Type` は保存した形式。

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/signing.test.ts
test("署名した URL は期限内なら通る", ...);
test("所有者・画像のキー・種類・期限のどれを書き換えても通らない", ...);
test("期限ちょうど以降は通らない", ...);
test("signatureExpiry は次の正時＋1時間", () =>
  expect(signatureExpiry(new Date("2026-12-03T10:15:00Z"))).toBe(Date.parse("2026-12-03T12:00:00Z") / 1000));

// relay/test/images-store.test.ts（env.IMAGES・env.DATA を使う。各テストの前に中身を消す）
test("POST /images は2つを保存して imageKey を返し、保存量を足す", async () => {
  // 201、R2 に images/user-a/<imageKey>/original と thumb、state/usage.json の bytes が2つの合計
});
test("original が 2 MiB を超えると 413、thumb が 256 KiB を超えると 413", ...);
test("画像でない、GIF、片方がない は 400 invalid_image", ...);
test("上限を超えるなら保存せずに 507 storage_full", async () => {
  // testDeps({ imageStorageLimitBytes: 100 }) と、合計100バイトを超える2つ → 507、R2 に何も増えない
});
test("上限ちょうどまでは保存できる", ...);
test("POST /images/sign は自分の画像の URL を返し、その URL で読める", async () => {
  // user-a が保存 → sign → urls[imageKey].thumb を GET（認証なし）→ 200 と同じバイト列と Content-Type
});
test("他人の画像：URL の ownerId を書き換えると 403", async () => {
  // user-a の URL の ownerId を user-b に変える → 403 invalid_signature
});
test("user-b が user-a の imageKey を署名しても、user-b のパスになり読めない（404）", ...);
test("期限切れの URL は 403", ...); // deps.now を進める
test("imageKey の形が違えば sign は 400", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/signing.test.ts test/images-store.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src relay/test
git commit -m "feat(relay): store images in R2 with a quota and signed URLs"
```

### Task 7: バックアップの書き出し・暗号化・世代管理

**Files:**
- Create: `relay/src/backup/tables.ts`, `relay/src/backup/supabase-rest.ts`, `relay/src/backup/crypto.ts`, `relay/src/backup/retention.ts`, `relay/src/backup/status.ts`, `relay/src/backup/run.ts`, `relay/src/routes/backups.ts`
- Modify: `relay/src/app.ts`
- Test: `relay/test/backup-crypto.test.ts`, `relay/test/backup-retention.test.ts`, `relay/test/backup-run.test.ts`

**Interfaces:**
- Produces:
  - `BACKUP_TABLES`（戻す順）：`["platforms", "works", "editions", "copies", "console_models", "console_units", "photos", "wishlist_items", "user_settings"] as const`、`type TableName`
  - `IMAGE_COLUMNS: ReadonlyArray<{ table: TableName; column: string }>`：`works.cover_image_key`、`editions.image_key`、`console_models.image_key`、`photos.image_key`
  - `type Row = Record<string, unknown>`、`interface BackupSnapshot { version: 1; createdAt: string; tables: Record<TableName, Row[]> }`
  - `fetchAllRows(table: TableName, opts: { supabaseUrl: string; secretKey: string; fetch: typeof fetch; pageSize?: number }): Promise<Row[]>`：`GET <url>/rest/v1/<table>?select=*&order=<主キー>&limit=<pageSize>`（既定1000件ずつ）を `apikey: <secretKey>` で、空のページが返るまで読む。2ページ目からは前のページの最後の主キーの続き（`<主キー>=gt.<値>`）を読む（位置で読むと、読んでいる間に行が足されると同じ行が2回入り、消されると行を飛ばすため。#27）。主キーは `user_settings` だけ `owner_id`、ほかは `id`。200・206 以外は例外（メッセージに秘密キーを含めない）
  - `takeSnapshot(read: (table: TableName) => Promise<Row[]>, now: Date): Promise<BackupSnapshot>`
  - `encryptBackup(snapshot: BackupSnapshot, keyBase64: string): Promise<Uint8Array>`、`decryptBackup(bytes: Uint8Array, keyBase64: string): Promise<BackupSnapshot>`：着手前に確認したことの5の形式。鍵が32バイトでなければ・先頭が `GCB1` でなければ・`version` が 1 でなければ例外
  - `backupKeys(now: Date): { daily: string; weekly: string; monthly: string }`：日本時間（UTC+9）の日付で、Interfaces の R2 の表のキー
  - `keysToPrune(keys: string[], keep: number): string[]`：名前の新しい順に `keep` 件を残し、残りを返す
  - `readBackupStatus(data: R2Bucket, now: Date): Promise<BackupStatus>`、`recordBackupSuccess(data, now)`、`recordBackupFailure(data, now, message)`。`needsAttention` は `lastSuccessAt` がない・26時間以上前・`lastFailureAt` が `lastSuccessAt` より新しいとき `true`
  - `runBackup(deps: { data: R2Bucket; read: (table: TableName) => Promise<Row[]>; encryptionKey: string | undefined; now: Date }): Promise<{ ok: true; snapshot: BackupSnapshot } | { ok: false; error: string }>`：`takeSnapshot` → `encryptBackup` → `daily` に保存（同じ日は上書き）→ `weekly`・`monthly` はまだなければ同じ中身を保存 → 3つの場所それぞれで `keysToPrune`（7、4、12）を消す → `recordBackupSuccess`。どこかで失敗したら `recordBackupFailure` を記録して `{ ok: false }`（例外は投げない）。鍵がないときも、読み出し（Supabase への定期アクセスを兼ねる）は先に行い、その後で鍵がないことを失敗として記録する
  - `GET /backups/status`：`readBackupStatus` の結果

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/backup-crypto.test.ts
test("暗号化して復号すると元に戻る", ...);
test("先頭は GCB1 で、同じ中身でも毎回違うバイト列になる", ...);
test("鍵が違う、1バイトでも書き換えた、先頭が違うと復号できない", ...);
test("32バイトでない鍵は例外", ...);

// relay/test/backup-retention.test.ts
test("日付は日本時間で決める", () => {
  // 2026-12-06T16:00:00Z は日本時間で 12-07（月）
  expect(backupKeys(new Date("2026-12-06T16:00:00Z"))).toEqual({
    daily: "backups/daily/2026-12-07.json.gz.enc",
    weekly: "backups/weekly/2026-12-07.json.gz.enc",
    monthly: "backups/monthly/2026-12.json.gz.enc",
  });
});
test("週のキーはその週の月曜（日曜は前の月曜）", ...); // 2026-12-13（日）→ weekly 2026-12-07
test("keysToPrune は新しい順に残す", () =>
  expect(keysToPrune(["d/01", "d/03", "d/02"], 2)).toEqual(["d/01"]));

// relay/test/backup-run.test.ts（read は偽物、data は env.DATA）
test("fetchAllRows は1000件ずつページを送り、apikey に秘密キーを付ける", ...); // 偽の fetch で 2500 件
test("fetchAllRows は失敗した応答で例外にし、メッセージに秘密キーを含めない", ...);
test("8日続けて動かすと、daily は7つ、weekly・monthly は週・月ごとに1つ", async () => {
  // now を1日ずつ進めて runBackup を8回 → DATA の backups/daily/ が7件。最初の日の分が消えている
});
test("weekly と monthly は、その週・月で最初に成功したものを上書きしない", ...);
test("保存した daily を復号すると、読んだ全表の行になる", ...);
test("読み出しに失敗したら ok: false、失敗を記録し、バックアップを書かない", ...);
test("鍵がなくても読み出しは行い、失敗を記録する", ...);
test("GET /backups/status：成功の後は needsAttention が false、27時間後は true、失敗の後は true", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/backup-crypto.test.ts test/backup-retention.test.ts test/backup-run.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

`crypto.ts`・`tables.ts`・`retention.ts` は Workers 専用の型や API（`R2Bucket` など）を使わない。Task 9 の戻しのスクリプト（Bun）と結合テスト（Node）からそのまま読み込むため。gzip は `CompressionStream("gzip")`。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src relay/test
git commit -m "feat(relay): write encrypted daily backups with retention"
```

### Task 8: 毎日の定期実行と、参照されない画像の30日後削除

**Files:**
- Create: `relay/src/images/gc.ts`, `relay/src/scheduled.ts`
- Modify: `relay/src/index.ts`, `relay/src/deps.ts`
- Test: `relay/test/gc.test.ts`, `relay/test/scheduled.test.ts`

**Interfaces:**
- Consumes: Task 6 の `imageObjectKey`・`writeUsage`、Task 7 の `runBackup`・`IMAGE_COLUMNS`・`BackupSnapshot`
- Produces:
  - `referencedImages(snapshot: BackupSnapshot): Set<string>`：`IMAGE_COLUMNS` の値が null でない行から `"<owner_id>/<image_key>"` を集める
  - `collectImageGarbage(opts: { images: R2Bucket; data: R2Bucket; referenced: Set<string>; now: Date; graceDays?: number }): Promise<{ deleted: number; marked: number; totalBytes: number }>`：`images/` を全件（カーソルで続きを）一覧し、`<ownerId>/<imageKey>` ごとにまとめる。参照されていれば `state/image-orphans.json` から外す。参照されていなければ、記録がなければ `now` で記録、記録から `graceDays`（既定30）日以上たっていれば2つとも消して記録から外す。記録にあって R2 にないものも外す。`totalBytes` は消した後に残った画像の合計
  - `runDaily(deps: DailyDeps): Promise<void>`：`runBackup` → 成功したときだけ `collectImageGarbage` → その `totalBytes` で `writeUsage`。画像の削除が失敗してもバックアップの結果は変えない（例外は `console.error` に出して終える）
  - `interface DailyDeps { images: R2Bucket; data: R2Bucket; read: (table: TableName) => Promise<Row[]>; encryptionKey: string | undefined; now: Date }`、`createDailyDeps(env: RelayEnv, now: Date): DailyDeps`（`deps.ts`。`read` は `fetchAllRows` に `SUPABASE_URL` と `SUPABASE_SECRET_KEY` を渡したもの。秘密キーがなければ `read` は例外）
  - `index.ts` の `scheduled(controller, env, ctx)`：`ctx.waitUntil(runDaily(createDailyDeps(env, new Date(controller.scheduledTime))))`

- [ ] **Step 1: Write the failing tests**

```ts
// relay/test/gc.test.ts（env.IMAGES・env.DATA）
test("参照されない画像は初日に記録だけし、消さない", ...);
test("30日たったら original と thumb を消し、記録から外す", async () => {
  // 1日目に記録 → now を29日後にして実行（残る）→ 30日後にして実行（消える）
});
test("途中で参照が戻れば記録から外し、消さない", ...);
test("参照されている画像には触れない", ...);
test("他の利用者の同じ imageKey は別の画像として扱う", ...); // user-a/<k> は参照、user-b/<k> は参照なし
test("1000件を超える一覧もカーソルで最後まで見る", ...);
test("totalBytes は残った画像の合計", ...);

// relay/test/scheduled.test.ts
test("成功した日は、バックアップ・画像の記録・保存量の数え直しを行う", ...);
test("Supabase からの読み出しに失敗した日は、画像の削除処理を動かさず、失敗を記録する", async () => {
  // read が例外 → R2 の画像は残り、state/image-orphans.json は作られず、backup-status は失敗
});
test("scheduled のハンドラが runDaily を waitUntil に渡す", async () => {
  // createScheduledController({ scheduledTime, cron: "0 18 * * *" }) と createExecutionContext で
  // worker.scheduled を呼び、waitOnExecutionContext の後に state/backup-status.json がある
  // （テスト用の設定では SUPABASE_URL が https://supabase.test で外部への通信は禁止なので、失敗として記録される）
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run --cwd relay test --run test/gc.test.ts test/scheduled.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run --cwd relay test --run && bun run --cwd relay typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add relay/src relay/test
git commit -m "feat(relay): run daily backup, keep-alive and image cleanup"
```

### Task 9: バックアップから戻すスクリプト

**Files:**
- Create: `scripts/lib/restore.ts`, `scripts/restore-backup.ts`
- Modify: `package.json`（スクリプト `backup:restore`）、`.env.example`（`BACKUP_ENCRYPTION_KEY=` を追加）
- Test: `tests/scripts/restore-backup.test.ts`（引数の読み取り）、`tests/integration/backup-restore.test.ts`

**Interfaces:**
- Consumes: Task 7 の `decryptBackup`・`encryptBackup`・`takeSnapshot`・`fetchAllRows`・`BACKUP_TABLES`・`BackupSnapshot`（`relay/src/backup/` から相対パスで読み込む）
- Produces:
  - `parseRestoreArgs(argv: string[]): { file: string; ownerEmail: string; sourceOwnerId?: string; replace: boolean }`：`--file <path>`、`--owner-email <email>`（必須）、`--source-owner-id <uuid>`、`--replace`。足りなければ例外（使い方の説明つき）
  - `snapshotOwners(snapshot: BackupSnapshot): string[]`：行の `owner_id` の重複なしの一覧
  - `restoreSnapshot(admin: SupabaseClient, snapshot: BackupSnapshot, opts: { targetOwnerId: string; sourceOwnerId?: string; replace: boolean }): Promise<Record<TableName, number>>`：
    - 戻す元の所有者：`sourceOwnerId`、なければ `snapshotOwners` がちょうど1人ならその人、2人以上なら例外（`--source-owner-id` を求める）
    - 戻す先にすでに行があるとき、`replace` が `false` なら何も変えずに例外。`true` なら先に戻す先の行を消す（`works`、`console_models`、`wishlist_items`、`platforms`、`user_settings` の順。ほかは連鎖で消える）
    - `BACKUP_TABLES` の順に、`owner_id` を `targetOwnerId` に置き換えて、500件ずつ `insert` する。`id` と `created_at` はそのまま
    - 表ごとに戻した件数を返す
  - `scripts/restore-backup.ts`：`.env.local` の `SUPABASE_URL`・`SUPABASE_SECRET_KEY`・`BACKUP_ENCRYPTION_KEY` を使い、メールアドレスから利用者の ID を引き（管理用の API で一覧から探す）、戻した件数を表で出す。キーや行の中身は出力しない
  - 使い方：`bun run backup:restore -- --file ./backup.json.gz.enc --owner-email <メールアドレス> [--replace]`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/scripts/restore-backup.test.ts
test("parseRestoreArgs は --file と --owner-email を読む", ...);
test("--replace と --source-owner-id は任意", ...);
test("--file か --owner-email がなければ使い方つきの例外", ...);

// tests/integration/backup-restore.test.ts（手元の Supabase）
// 利用者 A を作り、ログインした A のクライアントで全9表に1行以上入れる（写真つきのパッケージ版、ゲーム機と1台、購入予定、設定）
test("書き出し→暗号化→復号→戻すと、全表の行が元どおりになる", async () => {
  // fetchAllRows（秘密キー）で takeSnapshot → A の行だけ残したスナップショット → encryptBackup → decryptBackup
  // → restoreSnapshot(admin, snap, { targetOwnerId: A, replace: true })
  // → 各表を A の owner_id で読み直し、id でそろえて戻す前と同じ（created_at も含む）
});
test("戻す先に行があり --replace がなければ、何も変えずに断る", ...);
test("別の利用者 B へ戻すと、owner_id が B になり、B でログインして読める", async () => {
  // A の行を消してから（id がぶつかるため）B へ戻す
});
test("所有者が2人いるスナップショットで sourceOwnerId がなければ断る", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run tests/scripts/restore-backup.test.ts && bun run test:integration tests/integration/backup-restore.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run test:integration && bun run typecheck && bun run lint`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add scripts package.json .env.example tests
git commit -m "feat: add a script to restore a backup into Supabase"
```

### Task 10: 本物のキーでの確認の道具と、文書、仕上げ

**Files:**
- Create: `relay/scripts/check-sources.ts`
- Modify: `relay/package.json`（スクリプト `check:sources`）、`README.md`（中継役の節）、`CLAUDE.md`（中継役のテストと設定の要点）、`docs/superpowers/specs/2026-11-30-game-collection-design.md`（「実装計画で確定したこと」に P3 の決定を足す）

**Interfaces:**
- Consumes: Task 3 の3つの取得元、Task 4 の `lookup`
- Produces: `bun run --cwd relay check:sources -- --jan <JAN> | --title <タイトル>`：`relay/.dev.vars` の取得元のキーを読み、3つの取得元に本物の `fetch` で問い合わせ、取得元ごとの状態と候補の数・最初の候補（タイトル、機種、画像URL）を出す。キーは出力しない。CI では動かさない

- [ ] **Step 1: `check-sources.ts` を書く**（`.dev.vars` は `KEY=VALUE` の行を読む小さな関数で読む。IGDB のトークンの保存先には、メモリだけの偽の `R2Bucket` を渡す）

- [ ] **Step 2: README に中継役の節を足す**

- 手元で動かす：`cp relay/.dev.vars.example relay/.dev.vars` → 値を入れる → `bun run --cwd relay dev`
- 各キーの取り方（楽天ウェブサービスのアプリ登録、Yahoo! デベロッパーネットワークの Client ID、Twitch の開発者アプリ）と、バックアップの鍵・署名の鍵の作り方（`openssl rand -base64 32`。バックアップの鍵はパスワード管理ソフトにも保存する）
- バックアップから戻す手順：`bunx wrangler r2 object get game-collection-data/backups/daily/<日付>.json.gz.enc --remote --file backup.json.gz.enc`（`relay/` で実行）→ `.env.local` に `BACKUP_ENCRYPTION_KEY` → `bun run backup:restore -- --file backup.json.gz.enc --owner-email <メールアドレス> [--replace]` → 戻した後の画像は、消してから30日以内のものだけ残っている
- 本番の R2 のバケット作成・秘密設定・公開は P8 で行う

- [ ] **Step 3: すべてのチェックを走らせる**

Run: `bun run lint && bun run typecheck && bun run test --run && bun run --cwd relay typecheck && bun run --cwd relay test --run && bun run test:integration && supabase test db && bun run format`
Expected: すべて成功

- [ ] **Step 4: Commit**

```bash
git add relay README.md CLAUDE.md docs
git commit -m "docs: describe the relay setup, secrets and backup restore"
```

- [ ] **Step 5: ブランチをプッシュして CI を確かめる（プルリクエストはまだ作らない）**

Run: `git push -u origin HEAD` → `gh run watch`
Expected: `web`・`rust`・`worker`・`supabase`・`secrets` のジョブがすべて成功

- [ ] **Step 6: 手元の Codex CLI で main との差分をレビューする**

Run: `codex review --base main`
指摘は1件ずつ判断する。直すものは直してテストを走らせ直してからコミットする。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く。

- [ ] **Step 7: Claude の最終レビュー（superpowers:requesting-code-review）→ 指摘への対応**

- [ ] **Step 8: 本物のキーでの確認を持ち主に頼む**

持ち主が `relay/.dev.vars` に取得元のキーを入れたら、`bun run --cwd relay check:sources -- --jan <手持ちのソフトの JAN>` と `--title <タイトル>` を走らせ、楽天の応答の項目が前提（`Items`・`title`・`hardware`・`jan`・`largeImageUrl`）と合っているかを確かめる。違えば楽天の処理と見本を直す。キーがまだなければ、プルリクエストの「持ち主が確かめること」に残す

- [ ] **Step 9: プッシュしてプルリクエストを作る（superpowers:finishing-a-development-branch で「プッシュしてプルリクエストを作る」）**

説明には、入っているもの、Interfaces の場所（この計画）、持ち主が確かめること（本物のキーでの確認、Cloudflare 側の設定は P8）、Codex の指摘で直さなかったものを書く。マージは持ち主の依頼を待つ。
