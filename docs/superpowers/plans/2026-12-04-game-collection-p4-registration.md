# ゲーム管理アプリ P4（登録）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iPhone のカメラ（PC は番号入力）でバーコードを読み、取得元の候補から選び、同じ版・似た作品への追加を選んで、パッケージ／ダウンロードの情報と状態の写真を入れて保存し、そのまま次を読む「連続登録」ができるようにする。保存したパッケージ画像と状態の写真は、一覧と詳細に表示する。

**Architecture:** 登録画面（`/register`）は「探す → 候補 → 入力」の3段を `useReducer` で持つ。取得元の問い合わせと画像の保存は、P3 の中継役の API（`GET /lookup`、`POST /images/fetch`、`POST /images`、`POST /images/sign`）を薄い `RelayApi` で呼ぶ。画像は端末で縮小してから送り、返った `imageKey` を、作品・版・1本・写真をまとめて作るデータベースの関数（`register_software`・`register_console`、`security invoker`）に渡して1回で保存する。どの画面にも依存しない判定（JAN の読み取り値の検証、機種の対応づけ、同じ版・似た作品の候補、縮小の大きさと画質）は純粋な関数にしてテストする。

**Tech Stack:** P2 と同じ（Vite＋React＋React Router、Tailwind CSS v4、shadcn/ui、TanStack Query、Vitest＋Testing Library、Supabase＋pgTAP）に、`barcode-detector`（zxing-cpp の WebAssembly 版。wasm は自前で配る）を足す。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「機能」の登録・画像、「データ」、「外部情報の取得と中継役」、「画面とデザインの方針」）。中継役の API は `docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md` の「Interfaces」と `relay/src/api-types.ts`。全体の順番は `2026-11-30-game-collection-roadmap.md` の P4。

## 着手前に確認したこと（2026-12-04 に確定）

1. **バーコードの読み取りは `barcode-detector`**（持ち主が選択）。標準の `BarcodeDetector` が EAN-13 に対応している端末ではそれを使い、ない端末（iPhone の Safari・Chrome）では同じ形の ponyfill（zxing-cpp の WebAssembly 版）を使う。wasm は CDN から読まず、Vite の `?url` で自前のファイルとして配る（電波の弱い店内や、外部への通信を増やさないため）
2. **保存した画像は、一覧と詳細に表示するところまで P4 で作る**（持ち主が選択）。一覧の棚と詳細でパッケージ画像を、詳細で状態の写真を、中継役の署名URLで表示する。詳細画面からの画像の差し替え、写真の追加・削除は P4 に入れず、イシューにする
3. **登録画面の機種は、今の機種マスターから選ぶだけにする**（持ち主が選択）。取得元の機種名がマスターになければ未選択で出し、利用者が選ぶ。新しい機種の追加は P7 の設定画面で行う
4. **PC 版（Tauri）ではカメラを使わない**。macOS でカメラを使うには `Info.plist` の `NSCameraUsageDescription` が要り、ないとアプリが止まるおそれがあるため。PC 版は番号入力だけ（USB のバーコードリーダーもそのまま使える）。PC のブラウザでは、カメラがあれば切り替えられる
5. **取得元のクレジット表記**：候補を出す画面と入力画面の下部に置く。Yahoo! は P3 で確かめた指定の HTML（「Webサービス by Yahoo! JAPAN」、`https://developer.yahoo.co.jp/sitemap/` へのリンク）。楽天は規定のページが確認時に 503 で読めなかったため、広く使われている「Supported by Rakuten Developers」（`https://developers.rakuten.com/` へのリンク）を置き、正しい表記はイシュー #23 の本物のキーでの確認と一緒に持ち主が確かめる（#23 にコメントする）。IGDB は非営利なら無料で、表示の規定は見つからなかったが、出典として「Data from IGDB.com」（`https://www.igdb.com/` へのリンク）を置く

## 設計書にない細部で、この計画で決めたこと

- 登録画面の入口は、画面上部の見出しの横に置くメニュー（「一覧」「登録」）。P7 が「設定」を同じメニューに足す（プルリクエストの本文に書く）
- 探し方は「カメラ」「番号」「タイトル」「手入力」の4つ。最初の探し方は、指で操作する端末（`(pointer: coarse)`）でカメラが使えればカメラ、ほかは番号。連続登録では、保存した後に同じ探し方へ戻る
- カメラは、同じ値を2回続けて読めたときだけ採用する（読み違いを減らすため）。EAN-13・EAN-8 はチェックディジットが合わなければ捨てる。UPC-A（12桁）は先頭に 0 を足して13桁にする
- 番号とタイトルで探すときの取得元の順は `user_settings.source_priority`（行がなければ `rakuten,yahoo,igdb`）。「他の取得元で探す」は、取得元を1つ選んで `sources=<その取得元>` で探し直す
- 登録先の候補（設計書の手順3）：同じ JAN の版（ゲーム機は機種の情報）があれば「◯本目として追加」、似たタイトルの作品があれば「「◯◯」の別の版として追加」を出す。候補があるときは、利用者がどれか（「新しい作品として登録」を含む）を選ぶまで保存できない。候補がなければ新しい作品として登録する
- 「似たタイトル」：タイトルから機種の語・かっこ書き・版の語（通常版・限定版など）を除き、検索用の正規化（P2 の `normalizeForSearch`）をしたものどうしで、片方がもう片方を含む（2文字以上）か、2文字ずつの組の一致度（Dice 係数）が 0.6 以上。点の高い順に3件まで
- 候補から作る作品のタイトルは、取得元の整えた商品名から機種の語（「-Switch」「【PS5】」「Switch版」など）を除いたもの。入力画面で直せる
- ゲーム機の候補を選んだときは、整えた商品名から機種名を除いたものを「色・エディション」の初期値にする
- パッケージ画像：候補の画像を初期値にし、「ファイルを選ぶ」「画像のURLから取り込む」「画像なし」に変えられる。新しい版・機種の情報を作るときだけ入れる（既存の版への追加では変えない）。作品の代表画像が空なら、同じ画像を代表画像にも入れる
- パッケージ画像の保存に失敗しても登録は続け、「パッケージ画像は保存できませんでした」と知らせる。状態の写真の保存に失敗したときは、何も登録せずに入力画面に残る
- 画像の縮小：元画像は長辺1280px、小さい画像は長辺400px、どちらも JPEG（拡大はしない）。画質を 0.82 から 0.1 ずつ下げ、元画像は 200KB（204,800 バイト）、小さい画像は 40KB（40,960 バイト）以下になった最初のものを使う。最低画質（0.42）でも収まらなければ一番小さいものを使い、中継役の上限（2 MiB・256 KiB）を超えるならエラーにする
- 署名URLは TanStack Query で `["signed-images", userId, キーを並べた文字列]` に持ち、`expiresAt` の5分前に取り直す。200件ずつに分けて頼む。中継役の URL が設定されていなければ、今の代わりの表示を出す
- 中継役の URL（`VITE_RELAY_URL`）は任意にする。ないときは、登録画面で「中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元で探せません」と出し、手入力だけ使える（写真とパッケージ画像は付けられない）
- 購入予定に入っている版と同じ JAN を登録したときは、その版への追加を候補に出す（「この版として登録（購入予定にある版）」）。購入予定から外す処理は P5（「買った」から登録）で作る

## Global Constraints

- 利用者は自分だけ。すべての表は `owner_id = auth.uid()` の行だけ読み書きでき、新しいデータベースの関数も `security invoker` で行レベルセキュリティの中で動かす。実行権は `authenticated` だけに付け、`public`・`anon` からは外す
- P1 のテーブル定義は変えない（P7 と共有しているため）。足すのは関数のマイグレーションだけ
- 中継役の API は P3 の「Interfaces」の形のまま使う。形を変える必要が出たら、先に持ち主に相談する（P7 も同じ API を使う）
- 画面側に置いてよい環境変数は `VITE_SUPABASE_URL`・`VITE_SUPABASE_PUBLISHABLE_KEY` と、この計画で足す `VITE_RELAY_URL`（中継役の URL は秘密ではない）だけ。秘密のキーは画面側に入れない
- 状態は5段階（5 新品同様、4 良い、3 普通、2 傷・汚れあり、1 難あり）。ダウンロードは状態・パッケージ（箱）・説明書・写真を持たない
- 状態の写真は1本・1台につき最大5枚。長辺1280px・1枚200KB前後に縮小する
- 前回の入力内容は引き継がない（連続登録で、保存のたびに入力を空に戻す）
- JAN は8桁か13桁の数字（先頭の0を残す）
- 外部の取得元の画像（候補の `imageUrl`）は保存するとき `POST /images/fetch` で取り込む。表示だけなら `<img referrerpolicy="no-referrer">` でそのまま出す
- 画面の文言は日本語。操作で配置がずれない。書体は Zen Maru Gothic の400と500だけ。部品は shadcn/ui。ライトとダークの両方
- テストは外部につながずに通る（中継役・カメラ・wasm の読み込みは偽物か手元のファイルを使う）。テストは `bun run test`（`bun test` は使わない）
- 開いているイシュー（#12・#14・#16・#17・#19〜#22・#25 など）は触らない。関わるものが見つかったら、そのイシューにコメントするか新しいイシューを作る

## Review Focus

1. 連続登録で同じソフトを2本続けて読む：2本目では、1本目で作った版への「2本目として追加」が候補に出るべき（保存の後にコレクションを読み直してから次の候補を出す）→ Task 8 にテスト
2. カメラが JAN を読み違える（チェックディジットが合わない値）、UPC-A の12桁を読む：読み違いは捨て、12桁は先頭に 0 を足した13桁にするべき → Task 5 にテスト
3. iPhone で撮った12メガピクセルの写真（4032×3024）を選ぶ：長辺1280px・200KB 前後になり、中継役の上限を超えないべき。どの画質でも上限を超えるならエラーにするべき → Task 4 にテスト
4. パッケージで写真を2枚付けた後にダウンロードへ切り替えて保存する：写真は送らず、データベースの関数に空の配列を渡すべき → Task 8 にテスト
5. 中継役の URL がない、または中継役が `401`（ログアウト済み）・`503 auth_unavailable` を返す：画面は落ちずに理由を出し、手入力での登録は続けられるべき → Task 7 にテスト

---

## ファイル構成

```
supabase/
  migrations/20261204100000_registration_functions.sql   register_software・register_console
  tests/21_registration_functions.test.sql
src/
  lib/env.ts                         VITE_RELAY_URL を読む（任意）
  relay/client.ts                    RelayApi（lookup・fetchImage・uploadImage・signImages）、RelayError
  relay/RelayApiContext.tsx          RelayApiProvider、useRelayApi
  images/resize.ts                   fitWithin、encodeUnderTarget、prepareImage、ImageCodec
  images/browserCodec.ts             createImageBitmap と canvas による本物の ImageCodec
  images/upload.ts                   uploadImageSource（URL・ファイルから縮小して保存）
  images/useImageUrls.ts             署名URLの取得と更新
  components/collection/CoverArt.tsx 画像があれば画像を出す
  components/collection/PhotoStrip.tsx 詳細の写真の並びと拡大表示
  collection/types.ts, api.ts        画像の列と写真の読み込み、登録の関数、取得元の優先順
  collection/shelf.ts                ShelfItem に imageKey
  register/jan.ts                    toJan（読み取り値の検証）、normalizeJanInput
  register/barcodeReader.ts          createBarcodeReader（標準の BarcodeDetector か ponyfill）
  register/BarcodeScanner.tsx        カメラの映像と読み取り
  register/matching.ts               cleanWorkTitle、matchPlatform、registrationTargets
  register/state.ts                  登録画面の reducer
  register/save.ts                   saveRegistration
  register/SourceCredits.tsx         取得元のクレジット表記
  routes/RegisterPage.tsx            /register（探す・候補・入力をつなぐ）
  routes/register/SearchStep.tsx, CandidatesStep.tsx, FormStep.tsx, PhotoPicker.tsx, CoverPicker.tsx
  routes/detail/UnitDialog.tsx       入力欄を UnitFields として切り出す
  routes/AppShell.tsx                メニュー（一覧・登録）
  App.tsx                            /register、RelayApiProvider
tests/
  fixtures/barcodes/ean13-4902370548495.png   見本画像
  integration/registration-api.test.ts
scripts/make-barcode-fixture.ts      見本画像を作る（一度だけ手で動かす）
```

---

### Task 1: 登録をまとめて行うデータベースの関数

**Files:**
- Create: `supabase/migrations/20261204100000_registration_functions.sql`, `supabase/tests/21_registration_functions.test.sql`

**Interfaces:**
- Produces（どれも `language plpgsql security invoker set search_path = ''`。`public`・`anon` から実行権を外し、`authenticated` に付ける）:
  - `public.register_software(p_work_id uuid, p_title text, p_edition_id uuid, p_platform_id uuid, p_edition_name text, p_jan text, p_image_key text, p_source text, p_source_ref text, p_format text, p_condition smallint, p_has_box boolean, p_has_manual boolean, p_memo text, p_photo_keys text[]) returns jsonb` — `{"work_id","edition_id","copy_id"}` を返す
    - `p_edition_id` があれば、その版に1本足す（作品・版の引数は使わない）。見えない版は `errcode = 'P0002'`
    - なければ新しい版を作る。`p_work_id` があればその作品に、なければ `p_title` で新しい作品を作る（代表画像は `p_image_key`）。既存の作品の代表画像が空なら `p_image_key` を入れる。版には `p_image_key`・`p_source`・`p_source_ref` を入れる
    - 1本を作り、`p_photo_keys` の順に写真の行を作る（`null` は空の配列と同じ）。5枚を超える・ダウンロードに写真は既存のトリガーが拒否し、全体が残らない
  - `public.register_console(p_model_id uuid, p_platform_id uuid, p_model_number text, p_color_edition text, p_jan text, p_image_key text, p_source text, p_source_ref text, p_condition smallint, p_has_box boolean, p_has_manual boolean, p_has_accessories boolean, p_memo text, p_photo_keys text[]) returns jsonb` — `{"model_id","unit_id"}`。`p_model_id` があればその機種の情報に1台足す（見えなければ `P0002`）、なければ機種の情報を作る

- [ ] **Step 1: Write the failing test**（`21_registration_functions.test.sql`。`20_collection_functions.test.sql` と同じく利用者A・Bを作り、Aとして実行）

```sql
-- 新しい作品：作品・版・1本・写真2枚ができ、代表画像と版の画像が同じキー、source・source_ref が入る
-- 既存の作品（代表画像なし）へ新しい版：作品の代表画像に p_image_key が入る
-- 既存の作品（代表画像あり）へ新しい版：代表画像は変わらない
-- 既存の版へ：版は増えず1本だけ増える、返す edition_id がその版
-- ダウンロードで写真あり → throws_ok（トリガーの例外）、作品も版も増えていない
-- 写真6枚 → throws_ok('photo limit exceeded')、何も増えていない
-- Bの版を p_edition_id に → throws_ok(..., 'P0002')
-- Bの作品を p_work_id に → throws_ok(..., '23503')
-- register_console：新しい機種の情報と1台と写真、既存の機種の情報へ1台、Bの機種の情報 → 'P0002'
-- anon → throws_ok(..., '42501')（2つとも）
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase test db`
Expected: FAIL（関数がない）

- [ ] **Step 3: マイグレーションを書き、手元の Supabase に当てる**

子の行を足すだけなので、親の行のロックは外部キーの確認（`FOR KEY SHARE`）に任せる（`delete_copy` などの `FOR UPDATE` と順番に処理される）。既存の版・機種の情報は `select … into … ; if not found then raise … using errcode = 'P0002'`。

Run: `supabase migration up`（`db reset` は使わない）

- [ ] **Step 4: Run test to verify it passes**

Run: `supabase test db`
Expected: すべて PASS（`12_all_tables.test.sql` の「anon は public の関数を実行できない」も通る）

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "feat: add database functions that register a copy or unit with its photos"
```

### Task 2: コレクションの読み込みに画像を足し、登録の API を足す

**Files:**
- Modify: `src/collection/types.ts`, `src/collection/api.ts`, `src/collection/shelf.ts`, `src/collection/testHelpers.ts`
- Test: `src/collection/api.test.ts`, `src/collection/shelf.test.ts`, `tests/integration/registration-api.test.ts`

**Interfaces:**
- Consumes: Task 1 の関数
- Produces:
  - 型（どれも任意の項目にして、既存のテストの見本を変えずに済むようにする。`fetchCollection` は必ず埋める）：`Photo = { id: string; imageKey: string }`、`Work.coverImageKey?: string | null`、`Edition.imageKey?: string | null`、`Copy.photos?: Photo[]`、`ConsoleModel.imageKey?: string | null`、`ConsoleUnit.photos?: Photo[]`
  - `ShelfItem.imageKey: string | null` — ソフトは作品の代表画像、なければ最初に画像がある版の画像。ゲーム機は機種の情報の画像
  - `type ImageRef = string | null`
  - `type SoftwareRegistration = { target: { kind: "edition"; editionId: string } | { kind: "work"; workId: string; edition: NewEdition } | { kind: "new"; title: string; edition: NewEdition }; copy: CopyInput; photoKeys: string[] }`、`type NewEdition = EditionInput & { imageKey: ImageRef; source: SourceId | "manual"; sourceRef: string | null }`
  - `type ConsoleRegistration = { target: { kind: "model"; modelId: string } | { kind: "new"; model: ConsoleModelInput & { imageKey: ImageRef; source: SourceId | "manual"; sourceRef: string | null } }; unit: UnitInput; photoKeys: string[] }`
  - `CollectionApi` に足す：`registerSoftware(input: SoftwareRegistration): Promise<{ workId: string; editionId: string }>`、`registerConsole(input: ConsoleRegistration): Promise<{ modelId: string }>`、`fetchSourcePriority(): Promise<SourceId[]>`（`user_settings` の行がなければ `["rakuten","yahoo","igdb"]`。知らない名前は除く）
  - `SourceId` は `import type { SourceId } from "../../relay/src/api-types"`

- [ ] **Step 1: Write the failing tests**

```ts
// src/collection/api.test.ts（偽の client）
test("registerSoftware：新しい作品は p_work_id・p_edition_id を null にして関数を呼ぶ", async () => {
  // rpc("register_software", { p_work_id: null, p_title: "星降る丘", p_edition_id: null, p_platform_id: "sw",
  //   p_image_key: "k1", p_source: "rakuten", p_source_ref: "4902370548495", p_format: "package", p_condition: 4, …, p_photo_keys: ["p1"] })
  // → 戻り値 { work_id: "w", edition_id: "e", copy_id: "c" } を { workId: "w", editionId: "e" } にする
});
test("registerSoftware：既存の版への追加は p_edition_id だけを入れる", ...);
test("registerSoftware：ダウンロードは状態・箱・説明書を null で送る", ...);
test("fetchSourcePriority：行がなければ既定の順、知らない名前は除く", ...);

// src/collection/shelf.test.ts
test("imageKey は作品の代表画像、なければ版の画像", ...);
```

```ts
// tests/integration/registration-api.test.ts（手元の Supabase。helpers.ts の adminClient・signedInClient を使う）
test("fetchCollection が代表画像・版の画像・写真を読める", async () => {});
test("registerSoftware と registerConsole で作ったものが fetchCollection に出る", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/collection && bun run test:integration tests/integration/registration-api.test.ts`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

`fetchCollection` の select に `works.cover_image_key`、`editions.image_key, source, source_ref`、`copies.photos(id, image_key, created_at)`、`console_models.image_key`、`console_units.photos(id, image_key, created_at)` を足し、写真は `created_at` の順に並べる。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run test:integration && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src tests/integration
git commit -m "feat: load images and photos, and register copies and units through database functions"
```

### Task 3: 中継役の呼び出し（RelayApi）と環境変数

**Files:**
- Create: `src/relay/client.ts`, `src/relay/RelayApiContext.tsx`
- Modify: `src/lib/env.ts`, `src/App.tsx`, `src/main.tsx`（必要なら）, `.env.example`, `CLAUDE.md`（画面側に置いてよい変数に `VITE_RELAY_URL` を足す）, `README.md`（手元で中継役を動かす手順に `VITE_RELAY_URL=http://localhost:8787`）
- Test: `src/relay/client.test.ts`, `src/lib/env.test.ts`

**Interfaces:**
- Produces:
  - `readPublicEnv(env)` の戻り値に `relayUrl: string | null`（空なら `null`、末尾の `/` は除く）
  - `type LookupRequest = ({ jan: string } | { title: string }) & { platform?: string; sources?: SourceId[] }`
  - `class RelayError extends Error { constructor(readonly code: string, message: string, readonly status: number) }`。`message` は中継役の日本語のメッセージ。通信できないときは `code: "network_error"`、`message: "中継役に接続できませんでした"`
  - `interface RelayApi { lookup(req: LookupRequest): Promise<LookupResponse>; fetchImage(url: string): Promise<Blob>; uploadImage(files: { original: Blob; thumb: Blob }): Promise<string>; signImages(imageKeys: string[]): Promise<SignResponse> }`
  - `createRelayApi(opts: { baseUrl: string; getAccessToken: () => Promise<string | null>; fetch?: typeof fetch }): RelayApi` — どの要求にも `Authorization: Bearer <トークン>`。トークンがなければ `RelayError("unauthorized", "ログインし直してください", 401)`。`lookup` のクエリは `jan` か `title`、`platform`、`sources`（カンマ区切り）。`uploadImage` は `multipart/form-data` の `original`・`thumb`（ファイル名 `original.jpg`・`thumb.jpg`）
  - `<RelayApiProvider api={RelayApi | null}>`、`useRelayApi(): RelayApi | null`
  - `App` の props に `relay?: RelayApi | null` を足す（テスト用）。省略時は `readPublicEnv(import.meta.env).relayUrl` があれば `createRelayApi`（トークンは `client.auth.getSession()` の `access_token`）

- [ ] **Step 1: Write the failing tests**

```ts
// src/relay/client.test.ts（偽の fetch）
test("lookup は jan・sources・platform をクエリに入れ、トークンを付ける", async () => {
  // GET http://relay.test/lookup?jan=4902370548495&platform=Nintendo+Switch&sources=yahoo
  // authorization: Bearer tok
});
test("エラーの応答は RelayError（code・日本語のメッセージ・status）にする", async () => {
  // 503 {"error":{"code":"auth_unavailable","message":"…"}} → code auth_unavailable、status 503
});
test("通信の失敗は network_error", ...);
test("トークンがなければ要求を送らずに unauthorized", ...);
test("uploadImage は original と thumb を multipart で送り imageKey を返す", ...);
test("fetchImage は画像の Blob を返す", ...);

// src/lib/env.test.ts
test("VITE_RELAY_URL がなければ relayUrl は null、あれば末尾の / を除く", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/relay src/lib/env.test.ts`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装し、`App.tsx` に `RelayApiProvider` を組み込む**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src .env.example CLAUDE.md README.md
git commit -m "feat: call the relay API from the app with the Supabase access token"
```

### Task 4: 画像の縮小と保存

**Files:**
- Create: `src/images/resize.ts`, `src/images/browserCodec.ts`, `src/images/upload.ts`
- Test: `src/images/resize.test.ts`, `src/images/upload.test.ts`

**Interfaces:**
- Consumes: Task 3 の `RelayApi`
- Produces:
  - `fitWithin(width: number, height: number, maxSide: number): { width: number; height: number }` — 長辺を `maxSide` 以下に縮め（拡大しない）、整数に丸める
  - `interface DecodedImage { width: number; height: number; close(): void }`
  - `interface ImageCodec { decode(source: Blob): Promise<DecodedImage>; encode(image: DecodedImage, size: { width: number; height: number }, quality: number): Promise<Blob> }`
  - `encodeUnderTarget(encode: (quality: number) => Promise<Blob>, targetBytes: number, maxBytes: number): Promise<Blob>` — 画質 `[0.82, 0.72, 0.62, 0.52, 0.42]` の順に試し、`targetBytes` 以下になった最初のものを返す。どれも超えれば一番小さいものを返し、それが `maxBytes` を超えれば `Error("画像を十分に小さくできませんでした")`
  - `prepareImage(source: Blob, codec?: ImageCodec): Promise<{ original: Blob; thumb: Blob }>` — 元画像は長辺1280・目標 204,800・上限 2,097,152、小さい画像は長辺400・目標 40,960・上限 262,144。読めない画像は `Error("画像を読み込めませんでした")`。最後に `close()`
  - `browserCodec: ImageCodec` — `createImageBitmap(blob, { imageOrientation: "from-image" })` で向きを直して読み、`OffscreenCanvas` があれば `convertToBlob({ type: "image/jpeg", quality })`、なければ `<canvas>` の `toBlob`。透過は白で塗る
  - `type ImageSource = { kind: "url"; url: string } | { kind: "file"; file: Blob }`
  - `uploadImageSource(relay: RelayApi, source: ImageSource, codec?: ImageCodec): Promise<string>` — URL は `relay.fetchImage` で中身を受け取ってから `prepareImage`、`relay.uploadImage` の `imageKey` を返す

- [ ] **Step 1: Write the failing tests**

```ts
// src/images/resize.test.ts（偽の codec：encode は size と quality から大きさの決まった Blob を返す）
test.each([
  [4032, 3024, 1280, { width: 1280, height: 960 }],
  [3024, 4032, 1280, { width: 960, height: 1280 }],
  [200, 200, 1280, { width: 200, height: 200 }],
])("fitWithin(%i, %i, %i)", (w, h, max, expected) => expect(fitWithin(w, h, max)).toEqual(expected));
test("encodeUnderTarget は目標以下になった最初の画質で止める", ...); // 0.82 は超え、0.72 で収まる → encode は2回
test("どの画質でも目標を超えるなら一番小さいもの、上限も超えるならエラー", ...);
test("12メガピクセルの写真は元画像 1280×960・小さい画像 400×300 で作り、上限を超えない", async () => {
  // 偽の codec の decode が 4032×3024 を返す。encode に渡った size を確かめる
});
test("読めない画像は「画像を読み込めませんでした」", ...);

// src/images/upload.test.ts
test("URL の画像は fetchImage で受け取ってから縮小して保存する", ...);
test("ファイルはそのまま縮小して保存する", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/images`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**（`browserCodec` は jsdom で動かないので、Task 10 で実機のブラウザで確かめる）

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src/images
git commit -m "feat: resize images on the device and store them through the relay"
```

### Task 5: バーコードの読み取り

**Files:**
- Create: `src/register/jan.ts`, `src/register/barcodeReader.ts`, `src/register/BarcodeScanner.tsx`, `scripts/make-barcode-fixture.ts`, `tests/fixtures/barcodes/ean13-4902370548495.png`
- Modify: `package.json`・`bun.lock`（`bun add barcode-detector@3.2.4`。2週間以上前に出た版にする）
- Test: `src/register/jan.test.ts`, `src/register/barcodeReader.test.ts`, `src/register/BarcodeScanner.test.tsx`

**Interfaces:**
- Produces:
  - `toJan(format: string, rawValue: string): string | null` — `ean_13` は13桁でチェックディジットが合うもの、`ean_8` は8桁で合うもの、`upc_a` は12桁で合えば先頭に `0` を足す。ほかは `null`
  - `normalizeJanInput(text: string): string | null` — NFKC、空白とハイフン（`-`・`ー`・`‐`・`−`）を除き、8桁か13桁の数字なら返す（中継役の `normalizeJan` と同じ決まり。チェックディジットは確かめない：手で打った番号はそのまま探す）
  - `interface BarcodeReader { detect(source: ImageBitmapSource | Blob): Promise<string[]> }` — 読めた JAN（`toJan` を通ったもの）
  - `createBarcodeReader(opts?: { wasmBinary?: ArrayBuffer }): Promise<BarcodeReader>` — `globalThis.BarcodeDetector` があり `getSupportedFormats()` に `ean_13` があればそれを、なければ `barcode-detector/ponyfill` の `BarcodeDetector` を使う。ponyfill は `prepareZXingModule({ overrides: { locateFile: (path, prefix) => path.endsWith(".wasm") ? wasmUrl : prefix + path } })`（`import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url"`）。`wasmBinary` を渡したらそれを使う（テスト用）。形式は `ean_13`・`ean_8`・`upc_a`
  - `canUseCamera(): boolean` — `navigator.mediaDevices?.getUserMedia` があり、Tauri の中（`"__TAURI_INTERNALS__" in window`）でない
  - `<BarcodeScanner onDetected={(jan: string) => void} reader?: Promise<BarcodeReader> getStream?: () => Promise<MediaStream> />` — 背面カメラ（`facingMode: "environment"`）の映像を出し、200ミリ秒ごとに `detect`。同じ値を2回続けて読めたら、カメラを止めて `onDetected`。画面から外れたらカメラを止める。カメラを使えないときは「カメラを使えません。番号で探してください。」（`role="alert"`）

- [ ] **Step 1: 見本画像を作る**

`scripts/make-barcode-fixture.ts`：`zxing-wasm/writer` の `writeBarcode("4902370548495", { format: "EAN13", scale: 3 })` で PNG を作り、`tests/fixtures/barcodes/ean13-4902370548495.png` に保存する（wasm は `node_modules/zxing-wasm/dist/full/zxing_full.wasm` を `wasmBinary` で渡す）。

Run: `bun scripts/make-barcode-fixture.ts`
Expected: PNG ができる

- [ ] **Step 2: Write the failing tests**

```ts
// src/register/jan.test.ts
test.each([
  ["ean_13", "4902370548495", "4902370548495"],
  ["ean_8", "49123456", "49123456"],
  ["upc_a", "045496590420", "0045496590420"],
])("toJan(%s, %s)", (f, v, jan) => expect(toJan(f, v)).toBe(jan));
test.each([["ean_13", "4902370548494"], ["ean_8", "49123457"], ["qr_code", "4902370548495"], ["ean_13", "490237054849"]])(
  "toJan(%s, %s) は null", (f, v) => expect(toJan(f, v)).toBeNull());
test.each([["４９０２３７０５４８４９５", "4902370548495"], [" 4902370-548495 ", "4902370548495"], ["123", null]])(
  "normalizeJanInput(%s)", (t, jan) => expect(normalizeJanInput(t)).toBe(jan));

// src/register/barcodeReader.test.ts（// @vitest-environment node。wasm は node_modules から読んで渡し、外部へ通信しない）
test("見本画像から JAN を読める", async () => {
  const reader = await createBarcodeReader({ wasmBinary });
  expect(await reader.detect(new Blob([png], { type: "image/png" }))).toEqual(["4902370548495"]);
});

// src/register/BarcodeScanner.test.tsx（偽の reader と getStream）
test("同じ値を2回続けて読めたら onDetected を呼び、カメラを止める", async () => {});
test("1回だけ読めた値では呼ばない", async () => {});
test("カメラを使えないと案内を出す", async () => {});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `bun run test --run src/register`
Expected: FAIL

- [ ] **Step 4: 上の Interfaces どおりに実装する**

ponyfill が Node で Blob を読めない場合は、`barcodeReader.ts` の ponyfill 側を `zxing-wasm/reader` の `readBarcodes` で包む形に替えてよい（Interfaces は変えない）。

- [ ] **Step 5: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck && bun run build`
Expected: すべて成功。`dist/assets/` に `zxing_reader-*.wasm` があり、ビルドした JS に `cdn.jsdelivr.net` が含まれない（`grep -r jsdelivr dist` が空）

- [ ] **Step 6: Commit**

```bash
git add src/register scripts/make-barcode-fixture.ts tests/fixtures package.json bun.lock
git commit -m "feat: read JAN barcodes from the camera with a self-hosted WebAssembly reader"
```

### Task 6: 機種の対応づけと登録先の候補

**Files:**
- Create: `src/register/matching.ts`
- Test: `src/register/matching.test.ts`

**Interfaces:**
- Consumes: P2 の `normalizeForSearch`（`src/collection/search.ts`）、`Collection`
- Produces:
  - `cleanWorkTitle(title: string): string` — 機種の語（`Nintendo Switch 2`・`Switch2`・`Switch 2`・`Nintendo Switch`・`Switch`・`PS5`・`PS4`・`PS3`・`PS Vita`・`PSVita`・`3DS`・`Xbox Series X|S`・`Xbox Series X`・`Xbox One`・`Wii U`・`Wii`・`Steam`）を、末尾の `-`・`－`・`/` の後、かっこ（`()`・`（）`・`【】`・`[]`・`［］`）の中、`◯◯版`・`for ◯◯` の形のときだけ取り除き、空白を整える。全部消えたら元の文字列
  - `matchPlatform(platforms: Platform[], candidate: { platformName: string | null; rawPlatform: string | null }): string | null` — `platformName` と名前が同じ機種、なければ `rawPlatform` を `normalizeForSearch` したものが名前か略称を正規化したものと同じ機種。なければ `null`
  - `type RegistrationTarget = { kind: "edition"; editionId: string; workTitle: string; platformId: string; copies: number; wishlisted: boolean } | { kind: "work"; workId: string; title: string; score: number } | { kind: "model"; modelId: string; platformId: string; units: number }`
  - `registrationTargets(collection: Collection, input: { kind: "soft" | "console"; jan: string | null; title: string }): RegistrationTarget[]` — ソフト：同じ JAN の版（購入予定にだけある版も）→ 似たタイトルの作品（同じ JAN の版を持つ作品は除く、3件まで、点の高い順）。ゲーム機：同じ JAN の機種の情報
  - `titleSimilarity(a: string, b: string): number` — 上の「似たタイトル」の決まり（含む＝1、それ以外は Dice 係数）

- [ ] **Step 1: Write the failing tests**

```ts
test.each([
  ["ゼルダの伝説 ティアーズ オブ ザ キングダム -Switch", "ゼルダの伝説 ティアーズ オブ ザ キングダム"],
  ["【PS5】グランツーリスモ7", "グランツーリスモ7"],
  ["マリオカート ワールド Switch2版", "マリオカート ワールド"],
  ["星のカービィ (Nintendo Switch)", "星のカービィ"],
  ["Switch", "Switch"],
])("cleanWorkTitle(%s)", (t, e) => expect(cleanWorkTitle(t)).toBe(e));
test("matchPlatform は名前が同じ機種、次に取得元の機種名の正規化で探し、なければ null", ...);
test("同じ JAN の版があれば「◯本目」の候補を先頭に出す", () => {
  // 2本ある版と同じ JAN → [{ kind: "edition", copies: 2, … }, …]
});
test("購入予定にだけある版も候補に出し、wishlisted を true にする", ...);
test("似たタイトルの作品を候補に出す（限定版・機種の語・かなの違いを無視）", () => {
  // 既存「ドラゴンクエストXI 過ぎ去りし時を求めて」に対し「ドラゴンクエストⅪ 過ぎ去りし時を求めて S -Switch」→ work の候補
});
test("似ていない作品は出さない", ...); // 「ボードゲーム」と「ドラゴンクエスト」
test("ゲーム機は同じ JAN の機種の情報を候補に出す", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/register/matching.test.ts`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/register && bun run lint && bun run typecheck`
Expected: 成功

- [ ] **Step 5: Commit**

```bash
git add src/register
git commit -m "feat: map source platforms and suggest existing editions or similar works"
```

### Task 7: 登録画面（探す・候補）とメニュー

**Files:**
- Create: `src/register/state.ts`, `src/register/SourceCredits.tsx`, `src/routes/RegisterPage.tsx`, `src/routes/register/SearchStep.tsx`, `src/routes/register/CandidatesStep.tsx`
- Modify: `src/App.tsx`（`/register`）, `src/routes/AppShell.tsx`（メニュー）
- Test: `src/register/state.test.ts`, `src/routes/RegisterPage.test.tsx`

**Interfaces:**
- Consumes: Task 3 の `useRelayApi`・`RelayError`、Task 5 の `BarcodeScanner`・`canUseCamera`・`normalizeJanInput`、Task 2 の `fetchSourcePriority`
- Produces:
  - `type SearchMode = "camera" | "jan" | "title" | "manual"`
  - `type RegisterState = { step: "search"; mode: SearchMode } | { step: "candidates"; mode: SearchMode; query: LookupRequest; response: LookupResponse | null; error: string | null; loading: boolean } | { step: "form"; mode: SearchMode; candidate: Candidate | null; formKey: number }`
  - `registerReducer(state, action)`。action：`{ type: "mode"; mode }`、`{ type: "search"; query }`、`{ type: "results"; response }`、`{ type: "failed"; message }`、`{ type: "choose"; candidate: Candidate | null }`（`null` は手入力）、`{ type: "back" }`（入力 → 候補、候補 → 探す）、`{ type: "saved" }`（探すに戻り、`mode` は保つ）
  - `/register`。上に探し方の切り替え（「カメラ」「番号」「タイトル」「手入力」。カメラは `canUseCamera()` のときだけ）。番号は `inputMode="numeric"` の欄で、Enter で探す（`normalizeJanInput` が `null` なら「JANは8桁か13桁の数字で入れてください」）。タイトルは欄と機種（任意、`platform` に機種名を渡す）
  - 候補：画像（`referrerPolicy="no-referrer"`、なければ機種の色の代わりの表示）、整えた商品名、取得元の機種名、JAN、取得元の名前（「楽天」「Yahoo!」「IGDB」）。各候補の「これを登録」。下に試した取得元ごとの結果（`found` 以外：「見つかりませんでした」「この探し方には対応していません」「キーが設定されていません」「回数の制限にかかりました。少し待ってからやり直してください」「問い合わせに失敗しました」）、「他の取得元で探す」（取得元のボタン。JAN では IGDB を押せない）、「手入力にする」、「探し直す」。読み込み中は同じ大きさの枠
  - 中継役がない：探し方は「手入力」だけで、「中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元で探せません」。`RelayError` はそのメッセージを出し、「手入力にする」を残す
  - `<SourceCredits />` — Yahoo! は次の HTML をそのまま（`dangerouslySetInnerHTML` を使わず JSX で同じ構造に）：`<a href="https://developer.yahoo.co.jp/sitemap/">Webサービス by Yahoo! JAPAN</a>`、楽天 `<a href="https://developers.rakuten.com/">Supported by Rakuten Developers</a>`、IGDB `<a href="https://www.igdb.com/">Data from IGDB.com</a>`。どれも `target="_blank" rel="noopener noreferrer"`
  - `AppShell`：見出しの右に `<nav aria-label="メニュー">` と `NavLink` の「一覧」（`/`、`end`）「登録」（`/register`）。今のページは選択色

- [ ] **Step 1: Write the failing tests**

```ts
// src/register/state.test.ts
test("保存すると探す段に戻り、探し方は保つ", ...);
test("入力から戻ると候補に、候補から戻ると探すに戻る", ...);
```

```tsx
// src/routes/RegisterPage.test.tsx（偽の RelayApi と CollectionApi、BarcodeScanner は偽の reader）
test("番号を入れて Enter で、優先順の sources と直した JAN で探す", async () => {
  // fetchSourcePriority → ["yahoo","rakuten","igdb"]、入力「４９０２３７０５４８４９５」→ lookup({ jan: "4902370548495", sources: [...] })
});
test("候補を出し、取得元ごとの結果とクレジットを出す", async () => {});
test("他の取得元で探すと、その取得元だけで探し直す。JAN では IGDB を押せない", async () => {});
test("中継役がないと手入力だけを出し、理由を出す", async () => {});
test("中継役が 503 を返したらメッセージを出し、手入力にできる", async () => {});
test("カメラで読めた JAN で探す", async () => {});
test("メニューの登録から /register に進み、今のページが分かる", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/register/state.test.ts src/routes/RegisterPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**（iPhone の幅で片手で押せる大きさ。ボタンの高さ44px以上、frontend-design の方針と `DESIGN.md` に沿う）

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the register screen with barcode, number and title search and candidates"
```

### Task 8: 登録画面（入力・保存・連続登録）

**Files:**
- Create: `src/register/save.ts`, `src/routes/register/FormStep.tsx`, `src/routes/register/PhotoPicker.tsx`, `src/routes/register/CoverPicker.tsx`
- Modify: `src/routes/detail/UnitDialog.tsx`（入力欄を `UnitFields`・`UnitDraft`・`emptyUnitDraft`・`toUnitInput` として export）, `src/routes/RegisterPage.tsx`
- Test: `src/register/save.test.ts`, `src/routes/register/FormStep.test.tsx`, `src/routes/RegisterPage.test.tsx`（連続登録）

**Interfaces:**
- Consumes: Task 2 の `registerSoftware`・`registerConsole`・型、Task 4 の `uploadImageSource`・`ImageSource`、Task 6 の `registrationTargets`・`cleanWorkTitle`・`matchPlatform`、P2 の `CopyFields`・`toCopyInput`・`parseJan`
- Produces:
  - `type RegistrationDraft = { kind: "soft"; target: RegistrationTarget | { kind: "new" }; title: string; edition: EditionInput; copy: CopyInput; source: SourceId | "manual"; sourceRef: string | null; cover: ImageSource | null; photos: Blob[] } | { kind: "console"; target: RegistrationTarget | { kind: "new" }; model: ConsoleModelInput; unit: UnitInput; source: …; sourceRef: …; cover: …; photos: Blob[] }`
  - `saveRegistration(deps: { api: CollectionApi; relay: RelayApi | null; codec?: ImageCodec }, draft: RegistrationDraft): Promise<{ coverFailed: boolean }>` — 写真を順に `uploadImageSource`（1枚でも失敗したら、`Error("写真を保存できませんでした：<理由>")` で登録しない）。ダウンロードなら写真は送らない。新しい版・機種の情報で `cover` があれば保存し、失敗したら `imageKey: null` で続けて `coverFailed: true`。既存の版・機種の情報への追加では `cover` を使わない
  - `<FormStep candidate={Candidate | null} collection={Collection} onSaved={() => void} onBack={() => void} />`
    - 上に「ソフト」「ゲーム機」の切り替え（初期値ソフト）
    - 登録先（`registrationTargets` の結果があるときだけ）：「新しい作品として登録」と各候補のラジオ。文言：版 `「<作品>」<機種名>に<copies+1>本目として追加`（`wishlisted` で本数0なら `「<作品>」<機種名>（購入予定にある版）として登録`）、作品 `「<タイトル>」の別の版として追加`、機種の情報 `<consoleTitle>に<units+1>台目として追加`。選ぶまで保存を押せない
    - 新しい作品：タイトル（初期値 `cleanWorkTitle(candidate.title)`）。新しい版：機種（初期値 `matchPlatform`）、版の名前、JAN（初期値 `candidate.jan`、`parseJan`）、パッケージ画像（`<CoverPicker>`：候補の画像を初期値、「ファイルを選ぶ」「画像のURLから取り込む」「画像なし」）
    - ゲーム機の新しい機種の情報：機種、型番、色・エディション（初期値は `cleanWorkTitle(candidate.title)` から機種名を除いたもの）、JAN、パッケージ画像
    - 1本：`CopyFields`。1台：`UnitFields`
    - 写真：`<PhotoPicker max={5}>`（「撮影する」＝ `capture="environment"`、「写真を選ぶ」＝ `multiple`、`accept="image/*"`）。縮小前の写真を小さく並べ、×で外せる。ダウンロードでは押せず「ダウンロード版には写真を付けられません」
    - 中継役がないときは、パッケージ画像と写真の欄を押せず「中継役のURLが設定されていないので、画像は付けられません」
    - 「保存」：保存中は「保存しています…」で押せない。成功したら `toast.success("登録しました")`（`coverFailed` なら `toast.warning("登録しました。パッケージ画像は保存できませんでした")`）→ `onSaved`。失敗したら入力を残してエラー文
  - `RegisterPage` は `onSaved` で `["collection"]` を読み直し（`await queryClient.invalidateQueries`）、`{ type: "saved" }` で探す段へ。入力は `formKey` で作り直すので前回の内容は残らない

- [ ] **Step 1: Write the failing tests**

```ts
// src/register/save.test.ts（偽の api・relay・codec）
test("写真を順に保存してから registerSoftware に imageKey を渡す", ...);
test("写真の保存に1枚でも失敗したら登録しない", async () => {
  // 2枚目の uploadImage が失敗 → rejects「写真を保存できませんでした」、registerSoftware は呼ばれない
});
test("ダウンロードなら写真を送らず photoKeys は空", async () => {
  // photos: [blob1, blob2]、copy.format = "download" → uploadImage は呼ばれず photoKeys: []
});
test("パッケージ画像の保存に失敗しても imageKey null で登録し coverFailed を返す", ...);
test("既存の版への追加ではパッケージ画像を保存しない", ...);
test("ゲーム機は registerConsole を呼ぶ", ...);
```

```tsx
// src/routes/register/FormStep.test.tsx
test("候補のタイトルから機種の語を除き、機種マスターの機種を選んでおく", async () => {});
test("同じ JAN の版があると登録先を選ぶまで保存できず、選ぶと既存の版に追加する", async () => {});
test("機種がマスターにないと未選択で、選ぶまで保存できない", async () => {});
test("写真は5枚まで、ダウンロードでは付けられない", async () => {});
test("中継役がないと画像と写真の欄を押せない", async () => {});

// src/routes/RegisterPage.test.tsx に追加
test("保存すると番号の欄に戻り、入力は空になる", async () => {});
test("同じ JAN を続けて登録すると、2本目では1本目の版への追加が候補に出る", async () => {
  // 1回目：registerSoftware の後 fetchCollection が新しい版を返す → 2回目の入力で「2本目として追加」
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/register src/routes/register src/routes/RegisterPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: fill in copy details, attach photos, and keep registering one after another"
```

### Task 9: 画像の表示（一覧・詳細）

**Files:**
- Create: `src/images/useImageUrls.ts`, `src/components/collection/PhotoStrip.tsx`
- Modify: `src/components/collection/CoverArt.tsx`, `src/routes/list/Shelf.tsx`, `src/routes/WorkPage.tsx`, `src/routes/ConsolePage.tsx`
- Test: `src/images/useImageUrls.test.tsx`, `src/components/collection/collection-parts.test.tsx`, `src/routes/ListPage.test.tsx`, `src/routes/WorkPage.test.tsx`, `src/routes/ConsolePage.test.tsx`

**Interfaces:**
- Consumes: Task 2 の画像の項目、Task 3 の `useRelayApi`
- Produces:
  - `useImageUrls(imageKeys: (string | null | undefined)[]): Map<string, { original: string; thumb: string }>` — 空・重複を除いて並べ替え、200件ずつ `signImages`。キー `["signed-images", userId, keys.join(",")]`、`staleTime` と `refetchInterval` は `expiresAt` の5分前まで。中継役がない・失敗したら空の Map
  - `<CoverArt … imageUrl?: string />` — `imageUrl` があれば 5:7 の枠に `object-cover` の `<img alt="">`（タイトルは枠の `aria-label` に）。読み込みに失敗したら代わりの表示に戻す
  - `<PhotoStrip photos={Photo[]} urls={Map<…>} />` — 小さい画像（56px 角）を並べ、押すと `Dialog` で元画像を出す（「閉じる」）。写真がなければ何も出さない
  - 棚は小さい画像、詳細の上は元画像。作品の詳細は1本ごとの行に、ゲーム機の詳細は1台ごとの行に `PhotoStrip`

- [ ] **Step 1: Write the failing tests**

```tsx
test("useImageUrls は重複を除いて200件ずつ頼む", async () => {}); // 250件 → signImages 2回
test("中継役がなければ頼まずに空", async () => {});
test("CoverArt は画像の URL があれば画像を出し、読み込みに失敗したら代わりの表示に戻す", async () => {});
test("棚の作品に代表画像があれば小さい画像を出す", async () => {});
test("詳細の1本の行に写真を並べ、押すと元画像を出す", async () => {});
test("ゲーム機の詳細に機種の情報の画像と1台ごとの写真を出す", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/images src/components src/routes`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: show stored cover images and condition photos in the list and details"
```

### Task 10: 仕上げ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「P4（登録）の計画で確定したこと」を足す）、`DESIGN.md`（登録画面とメニュー）、`docs/superpowers/plans/2026-11-30-game-collection-roadmap.md`（「画面側に置いてよいのは」に `VITE_RELAY_URL`）

- [ ] **Step 1: 手元で目で確かめる**

手元の Supabase（メインのチェックアウトで起動したもの。ポートがぶつかるなら持ち主に知らせる）に確認用のアカウントと見本データを入れ、`bun run --cwd relay dev`（`wrangler dev`、取得元のキーなし）と `VITE_RELAY_URL=http://localhost:8787` を付けた `bun run dev` を起動して、ブラウザで次を確かめる：番号で探す（取得元はすべて「キーが設定されていません」になる）→ 手入力で新しい作品を登録（写真2枚、パッケージ画像はファイル）→ 一覧と詳細に画像と写真が出る → 同じ JAN で続けて登録すると「2本目として追加」が出る → ダウンロードでは写真を付けられない → ゲーム機の登録 → 幅375pxでの表示、ライトとダーク。見本画像（`tests/fixtures/barcodes/`）を画面に出し、PC のカメラで読めることも確かめる（カメラがあれば）

- [ ] **Step 2: 全部のテストとチェックを走らせる**

Run: `bun run test --run && bun run test:integration && supabase test db && bun run --cwd relay test --run && bun run lint && bun run typecheck && bun run format:check && bun run build && cargo test --manifest-path src-tauri/Cargo.toml`
Expected: すべて成功

- [ ] **Step 3: 設計書・DESIGN.md・ロードマップを更新してコミット**

```bash
git add docs DESIGN.md
git commit -m "docs: record P4 decisions in the spec and DESIGN.md"
```

- [ ] **Step 4: 後回しにするものをイシューにする**

詳細画面からの画像の差し替えと写真の追加・削除（着手前に確認したこと 2）を新しいイシューにする。楽天のクレジット表記の確認をイシュー #23 にコメントする

- [ ] **Step 5: 手元の Codex でレビューし、指摘を1件ずつ判断する**

Run: `codex review --base main`
直すものは直してテストを走らせ直してからコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く

- [ ] **Step 6: Claude の最終レビュー（superpowers:requesting-code-review）を受けて直す**

- [ ] **Step 7: ブランチをプッシュして CI が通るのを確かめ、プルリクエストを作る（superpowers:finishing-a-development-branch で「プッシュしてプルリクエストを作る」）。本文に、共通の部分（メニュー）を変えた内容を書く。マージは持ち主の依頼を待つ**
