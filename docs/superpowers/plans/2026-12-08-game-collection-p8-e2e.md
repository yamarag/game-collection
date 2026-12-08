# ゲーム管理アプリ P8（配布）のうち E2E テスト 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web版（Playwright：Chrome 系と、iPhone の画面サイズの Safari 系）と PC版（WebdriverIO＋`@wdio/tauri-service`＋`tauri-plugin-wdio-webdriver`）の E2E テストを作り、Linux の CI で毎回走らせる。

**Architecture:** E2E は手元（CI では同じジョブの中）で起動した Supabase に、実行ごとに作る使い捨てのアカウント（`test-e2e-<uuid>@example.com`）で接続する。見本データは `scripts/seed-sample.ts` の `seedSample` で入れ、終わったらアカウントごと消す（データは `on delete cascade` で消える）。`supabase db reset` は使わない。中継役の代わりに、決まった候補を返す偽の中継役（Node の `http` サーバー）をテストの中で立て、画面は `VITE_RELAY_URL` でそこへつなぐ。カメラは使えないので、テストの側で `getUserMedia` と `BarcodeDetector` を差し替えて「読み取れた」JAN を渡す（アプリのコードは変えない）。PC版の WebDriver の仕組みは Cargo の feature `webdriver` を付けたビルドにだけ入れる。

**Tech Stack:** `@playwright/test` 1.65.1、WebdriverIO 9.33.1（`@wdio/cli`・`@wdio/local-runner`・`@wdio/mocha-framework`・`@wdio/spec-reporter`・`@wdio/globals`）、`@wdio/tauri-service` 2.0.0-next.1、Rust の `tauri-plugin-wdio-webdriver` 2.0.0-next.1（どちらも先行版。版を固定する。下の「着手後に決めたこと」）。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「開発・テスト・配布・更新」の「テスト」の表の E2E の2行と、その下の「カメラでの読み取りはE2Eでは使えないので、『読み取れた』結果を差し込んでその後の流れを確かめる」）。全体の順番は `2026-11-30-game-collection-roadmap.md` の P8。P8 のうち、本番の土台・Web版の公開・PC版のリリースはこの計画に含めない。

## 着手前に確認したこと（2026-12-08 に確定）

1. **Web版で確かめる流れは「ログイン」「一覧と詳細」「登録」「検索と購入予定」**（持ち主が選択）。取り込み（CSV）・設定・編集と削除・画像は後で足す。足しやすいよう、流れごとにファイルを分ける
2. **中継役は偽物を立てる**（持ち主が選択）。Web版でも PC版でも同じものを使う。取得元・中継役の本物には通信しない
3. **PC版で確かめる流れは「ログインと番号の登録」**（持ち主が選択）
4. **CI は Linux で毎回走るジョブとして `ci.yml` に足す**（持ち主の指示）。Mac・Windows でのリリース時の実行は、PC版のリリースの流れを作るときに入れる。shared-workflows への移動は後で行う
5. **ロードマップと設計書は書き換えない**（持ち主の指示）
6. **開いているイシューは触らない**。E2E で不具合が見つかったら、このプルリクエストでは直さずにイシューに上げる

## 着手後に決めたこと（2026-12-08）

- **PC版の WebDriver の仕組みは 2.0 の先行版（2.0.0-next.1）を版を固定して使う**（持ち主が選択）。正式版の `tauri-plugin-wdio-webdriver` 1.5.1 は gtk 0.18 を使い、今の Tauri 2.13（gtk 0.19）と同じビルドに入れられなかった。2.0.0-next.1 は Tauri 2.13 以上が前提で、npm の `@wdio/tauri-service` も同じ版にそろえる（WebdriverIO 9.33 以上で動く）。2.0 の正式版が出たら上げる（イシューにする）
- **テスト用のビルドはアプリの識別子を変える**（`e2e/desktop/tauri.e2e.conf.json` の `io.github.yamarag.game-collection.e2e`）。PC版はログインの状態をアプリのデータに残すので、持ち主の PC版と場所を分け、テストの始めに `localStorage` を消す
- **テスト用のビルドの画面は `dist-e2e-desktop/` に出す**（`tauri.e2e.conf.json` の `build`）。`dist/` を上書きしない
- **リリースのビルドで feature `webdriver` を付けたら `compile_error!` で止める**
- **データを変える Playwright のファイルは、worker 単位の option `accountGroup` で別のアカウントにする**。アカウントは worker ごとで、ファイルをまたいで使い回されるため
- **CI では Playwright のトレースと HTML のレポートを作らない**。どちらも入力した値（パスワードなど）を残すので、失敗したときに上げるのはスクリーンショットと `error-context.md` だけにする。`supabase start` の標準出力（手元のキー）もログに出さない
- **サービスが操作のたびにウィンドウの状態を確かめる処理は止める**。この処理は `tauri-plugin-wdio`（画面への組み込みも要る）を前提にし、ないと操作ごとに5秒待つ。ウィンドウは1つなので、テストの始めに明示の `switchToWindow` を呼んで止める（サービスの仕様）

## 設計書にない細部で、この計画で決めたこと

- **ファイルの置き場所**：`e2e/support/`（Web と PC で共通）、`e2e/web/`（Playwright）、`e2e/desktop/`（WebdriverIO）。Playwright の流れは `e2e/web/<流れ>.spec.ts`、PC版は `e2e/desktop/specs/<流れ>.e2e.ts`。`vitest` の対象（`*.test.ts`）とは名前で分ける
- **Playwright の projects**：`chrome`（`devices["Desktop Chrome"]`）と `iphone`（`devices["iPhone 15"]`、WebKit）。4つの流れを両方で走らせる。登録は、`iphone` ではカメラ、`chrome` では番号入力で探す
- **アカウント**：Playwright は worker ごとに1つ作る（worker 単位の fixture）。ログインは worker ごとに1回だけ画面で行い、その `storageState` を各テストで使う（Supabase の `sign_in_sign_ups` は 5 分に 30 回までで、ほかの worktree のテストと共有しているため、ログインの回数を減らす）。ログインの流れのテストだけは未ログインで始める。WebdriverIO は実行ごとに1つ作る（`onPrepare` で作り、`onComplete` で消す）
- **パスワード**：`test-${randomUUID()}`（12文字以上）。ファイルには保存しない
- **ポート**：画面（`vite preview`）は `E2E_WEB_PORT`（既定 4173）、偽の中継役は `E2E_RELAY_PORT`（既定 8788。本物の手元の中継役は 8787）。画面のビルドは `dist-e2e/`（`.gitignore` に足す）に出し、`dist/` を上書きしない
- **接続先**：`.env.local` は読まない。`supabase status -o env` の `API_URL`・`PUBLISHABLE_KEY`・`SECRET_KEY` を使い、`API_URL` が手元（`localhost`・`127.0.0.1`・`[::1]`）でなければ止める（`assertLocalSupabase` を使う）
- **外への通信の見張り（Web版）**：各テストで `127.0.0.1`・`localhost` 以外への通信を止めて記録し、テストの終わりに記録が空であることを確かめる
- **偽の中継役**：`GET /lookup`（`jan` が一覧にあればその候補、なければ候補なし）、`POST /images/sign`（`urls` は空）、`GET /backups/status`（成功済み・`needsAttention: false`）、`/health`。`authorization: Bearer <何か>` がなければ 401。CORS はどの origin も許す（Tauri の `tauri://localhost` からも呼ぶため）。それ以外は 404 の `ApiError`
- **偽の候補**：JAN `2000000000015`（先頭 2 は店内用の番号で、実在の商品と重ならない。チェックディジットは合う）、タイトル「E2E 星のかけら」、取得元 `rakuten`、機種 `Nintendo Switch`、画像なし
- **カメラの差し替え**：`page.addInitScript` で、`navigator.mediaDevices.getUserMedia` を空の `MediaStream` を返すものに、`window.BarcodeDetector` を `getSupportedFormats()` が `["ean_13"]`、`detect()` が `[{ format: "ean_13", rawValue: <JAN> }]` を返すものに置き換える。アプリは同じ値を2回続けて読めたら採用するので、毎回同じ値を返せばよい
- **PC版の WebDriver**：`src-tauri/Cargo.toml` に feature `webdriver = ["dep:tauri-plugin-wdio-webdriver"]` を足し、`default` には入れない（2.0 ではさらに、環境変数 `TAURI_WEBDRIVER_PORT` がないとサーバーを起動しない）。`lib.rs` で `#[cfg(feature = "webdriver")]` のときだけ `.plugin(tauri_plugin_wdio_webdriver::init())` を足す（`cfg(debug_assertions)` の依存の書き方は Cargo では効かず、配布するビルドにも入ってしまうため使わない）。テスト用ビルドは `tauri build --debug --no-bundle --features webdriver`
- **CI**：`ci.yml` に `e2e-web` と `e2e-desktop` の2つのジョブを足す（並行して走る）。どちらも自前で Supabase を起動する（`supabase.yml` と同じ `-x` の指定）。失敗したときは Playwright のレポートを artifact に上げる。使う Actions は SHA で固定する

## Global Constraints

- テストは `bun run test`（`bun test` は使わない）。パッケージは Bun（`bun add -d`）。ロックファイルは `bun.lock` だけ
- 本番のデータには触れない。テストのアカウントや値は明らかな偽物（`test-...`）にする
- 外部（取得元・中継役の本物）には通信しない
- 手元の Supabase はすべての worktree で共有している。`supabase db reset` やほかのアカウントのデータを消す処理は入れない
- WebDriver の仕組みはテスト用のビルドにだけ入れ、配布するアプリには入れない
- 画面側の環境変数は `VITE_SUPABASE_URL`・`VITE_SUPABASE_PUBLISHABLE_KEY`・`VITE_RELAY_URL` だけ。`SECRET_KEY` はテストの Node 側だけで使う
- Actions はバージョンを SHA で固定する
- 実行ログにメールアドレスや利用者 ID を出さない

## Review Focus

1. **ほかの worktree のテストと同時に走る**：ほかのアカウントのデータを消さず、自分のアカウントだけを消す。→ Task 1 の `deleteTestAccount` は ID を指定して消すだけ（テストで確かめる）
2. **テストが途中で落ちる**：アカウントが残らない。→ Task 2・Task 6 で、fixture の後片付けと `onComplete` は失敗したテストのあとも動く形にする
3. **外への通信が紛れ込む**（フォントの CDN、画像 URL など）。→ Task 2 の見張りで、Web版のテストを失敗させる
4. **WebDriver の仕組みが配布するビルドに入る**。→ Task 6 で、`Cargo.toml` の `default` の feature に `webdriver` が入っていないことを単体テストで確かめる
5. **`supabase status` が手元以外を指している**。→ Task 1 の `readLocalSupabase` が止める（テストで確かめる）

---

### Task 1: 共通の土台（接続先・アカウント・偽の中継役）

**Files:**
- Create: `e2e/support/local-supabase.ts`、`e2e/support/account.ts`、`e2e/support/fake-relay.ts`、`e2e/support/catalog.ts`、`e2e/tsconfig.json`
- Modify: `package.json`（`@playwright/test` などを devDependencies に）、`tsconfig.json`（references に `e2e/tsconfig.json`）、`.gitignore`（`dist-e2e`、`e2e/.output`、`test-results`、`playwright-report`）、`.prettierignore`、`eslint.config.js`（ignores に出力先）
- Test: `tests/e2e/fake-relay.test.ts`、`tests/e2e/local-supabase.test.ts`、`tests/integration/e2e-account.test.ts`

**Interfaces:**
- Produces:
  - `parseStatusEnv(text: string): Record<string, string>`、`readLocalSupabase(): { url: string; publishableKey: string; secretKey: string }`（`supabase status -o env` を読む。手元でなければ `assertLocalSupabase` の例外）
  - `relayPort(): number`、`webPort(): number`、`frontendEnv(): { VITE_SUPABASE_URL: string; VITE_SUPABASE_PUBLISHABLE_KEY: string; VITE_RELAY_URL: string }`（`VITE_RELAY_URL` は `http://127.0.0.1:${relayPort()}`）
  - `type TestAccount = { email: string; password: string; userId: string }`、`createTestAccount(): Promise<TestAccount>`（`createUser` ＋ `seedSample`）、`deleteTestAccount(userId: string): Promise<void>`
  - `E2E_CANDIDATE: Candidate`（上の偽の候補）、`E2E_JAN = "2000000000015"`
  - `startFakeRelay(opts: { port: number; candidates?: Candidate[] }): Promise<{ url: string; close(): Promise<void> }>`

- [ ] **Step 1: 失敗するテストを書く**
  - `tests/e2e/local-supabase.test.ts`：`parseStatusEnv('API_URL="http://127.0.0.1:54321"\nSECRET_KEY="x"')` が `{ API_URL: "http://127.0.0.1:54321", SECRET_KEY: "x" }`。`frontendEnv` が `E2E_RELAY_PORT=9999` のとき `VITE_RELAY_URL` を `http://127.0.0.1:9999` にする（`readLocalSupabase` は引数で差し替えられるようにする：`frontendEnv(local = readLocalSupabase())`）
  - `tests/e2e/fake-relay.test.ts`（空きポート `0` で起動）：`GET /lookup?jan=2000000000015` に Bearer を付けると `candidates[0].title === "E2E 星のかけら"`、`attempts` が `[{ source: "rakuten", status: "found" }]`。知らない JAN は `candidates: []`、`attempts` が `[{ source: "rakuten", status: "empty" }]`。Bearer なしは 401 で `error.code === "unauthorized"`。`OPTIONS /lookup`（`origin: tauri://localhost`）は 204 で `access-control-allow-origin` が付く。`POST /images/sign` は `urls: {}`。`GET /backups/status` は `needsAttention: false`。知らない道は 404 の `not_found`
  - `tests/integration/e2e-account.test.ts`：`createTestAccount()` のメールが `test-e2e-` で始まり、そのアカウントでログインすると作品が見本データと同じ数（`seedSample` の戻り値の `works`）だけ読める。別に作ったアカウントは `deleteTestAccount` のあとも残り、消したアカウントはログインできない
- [ ] **Step 2: 走らせて落ちるのを確かめる**：`bun run test --run tests/e2e` と `bun run test:integration -- e2e-account` が「モジュールがない」で落ちる
- [ ] **Step 3: 実装する**。`startFakeRelay` は `node:http` で書く（Playwright・WebdriverIO の Node の中で動かすため）。`port: 0` のときは実際のポートを `url` に入れる
- [ ] **Step 4: 走らせて通るのを確かめる**（上の2つのコマンド、`bun run typecheck`、`bun run lint`）
- [ ] **Step 5: コミット**：`test(e2e): add shared e2e support (local supabase, account, fake relay)`

### Task 2: Playwright の土台とログインの流れ

**Files:**
- Create: `e2e/web/playwright.config.ts`、`e2e/web/fixtures.ts`、`e2e/web/global-setup.ts`、`e2e/web/login.spec.ts`
- Modify: `package.json`（scripts `e2e:web`）

**Interfaces:**
- Consumes: Task 1 の `readLocalSupabase`・`frontendEnv`・`webPort`・`relayPort`・`createTestAccount`・`deleteTestAccount`・`startFakeRelay`
- Produces（`e2e/web/fixtures.ts`）：`test`（`@playwright/test` の `test.extend`）と `expect`。fixture：`account: TestAccount`（worker）、`authState`（worker。画面でログインした `storageState`）、option `loggedIn: boolean`（既定 `true`。`false` なら `storageState` を空にする）、自動の外部通信の見張り。関数 `openMenu(page: Page, label: string): Promise<void>`（見えている「メニュー」か「タブ」のリンクを押す）

- [ ] **Step 1: 設定を書く**。`playwright.config.ts`：`testDir: "."`、`testMatch: "*.spec.ts"`、`outputDir: "../.output/test-results"`、reporter は CI なら `[["github"], ["html", { outputFolder: "../.output/playwright-report", open: "never" }]]`、手元は `list`。`retries: CI ? 1 : 0`、`workers: CI ? 2 : undefined`、`forbidOnly: CI`。`webServer.command` は `bunx vite build --outDir dist-e2e --emptyOutDir && bunx vite preview --outDir dist-e2e --port <webPort> --strictPort`、`env` は `frontendEnv()`、`url` は `http://127.0.0.1:<webPort>`、`reuseExistingServer: false`、`timeout: 120_000`。`globalSetup` は偽の中継役を起動し、止める関数を返す。`supabase status` は設定を読むたびに走らないよう、最初に読んだ値を `process.env` に入れて worker へ引き継ぐ
- [ ] **Step 2: 失敗するテストを書く**（`login.spec.ts`、`test.use({ loggedIn: false })`）
  - 「未ログインで開くとログイン画面になる」：`/` を開くと URL が `/login`、見出し「ログイン」が見える
  - 「パスワードが違うと理由が出る」：正しいメールと `test-wrong-password` で「ログイン」→ `role=alert` に「メールアドレスかパスワードが違います」、URL は `/login` のまま
  - 「正しければ一覧が開く」：URL が `/`、棚（`list` 名「棚」）に「星降る丘のレーサー」が見える
- [ ] **Step 3: 走らせて落ちるのを確かめる**：`mise exec -- bun run e2e:web -- login` が、fixtures がない／設定がないで落ちる
- [ ] **Step 4: fixtures を実装する**。外部通信の見張りは `context.route("**/*")` で、URL のホストが `127.0.0.1`・`localhost` 以外なら `abort()` して記録し、テストの後で `expect(blocked).toEqual([])`
- [ ] **Step 5: 走らせて通るのを確かめる**：`mise exec -- bun run e2e:web -- login` が chrome と iphone の両方で通る。`supabase status` を止めた状態では分かる文言で止まることも見る
- [ ] **Step 6: コミット**：`test(e2e): add playwright setup and login flow`

### Task 3: 一覧と詳細の流れ

**Files:**
- Create: `e2e/web/list-detail.spec.ts`

- [ ] **Step 1: テストを書く**
  - 「見本の作品が一覧に出る」：棚に「星降る丘のレーサー」「海底都市アトラ」が見え、「ドットの冒険 64」（購入予定だけ）は見えない
  - 「検索と絞り込みで1件にしぼれる」：「タイトルで探す」に `ドラゴン`（全角）を入れると、棚は「ﾄﾞﾗｺﾞﾝ・クエスト外伝 風の章」の1件だけ。続けて「絞り込み」の機種「PlayStation 4」を選んでも1件のまま。機種「スーパーファミコン」の代わりに「Nintendo Switch」だけを選ぶと 0 件（検索とのかけ合わせ）
  - 「詳細が開ける」：その作品を押すと見出しに作品名、「PlayStation 4」「リマスター版」「スーパーファミコン」が見える
- [ ] **Step 2: 走らせる**：`mise exec -- bun run e2e:web -- list-detail` が両方の project で通る（画面はすでにあるので、通らなければ、セレクタの誤りかアプリの不具合かを見分ける。アプリの不具合ならイシューに上げ、そのテストは `test.fixme` にして理由とイシュー番号を書く）
- [ ] **Step 3: コミット**：`test(e2e): add list and detail flow`

### Task 4: 登録の流れ（カメラの差し込みと番号入力）

**Files:**
- Create: `e2e/web/camera.ts`、`e2e/web/register.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `E2E_JAN`・`E2E_CANDIDATE`
- Produces: `fakeCamera(page: Page, jan: string): Promise<void>`（`page.addInitScript` で差し替える。ページを開く前に呼ぶ）

- [ ] **Step 1: テストを書く**
  - 「iPhone ではカメラで読めた JAN から登録できる」（`iphone` だけ）：`fakeCamera(page, E2E_JAN)` →「登録」タブ → 探し方「カメラ」→ 候補に「E2E 星のかけら」→「これを登録」→ 入力の段で「保存」→「登録しました」が出る →「一覧」で棚に「E2E 星のかけら」が見える
  - 「PC の画面では番号で探して登録できる」（`chrome` だけ）：「登録」→ 探し方「番号」→ JAN に `2000000000015` を入れて「探す」→ 以降は同じ
- [ ] **Step 2: 走らせる**：`mise exec -- bun run e2e:web -- register`
- [ ] **Step 3: コミット**：`test(e2e): add registration flow with injected barcode`

### Task 5: 検索と購入予定の流れ

**Files:**
- Create: `e2e/web/search-wishlist.spec.ts`

- [ ] **Step 1: テストを書く**
  - 「所持品と購入予定をまとめて探せる」：「検索」で `ドットの冒険` を入れると結果が1件で、購入予定の印が付く。`星降る丘` を入れると所持品の結果が出る
  - 「購入予定の『買った』から登録すると、購入予定から外れる」：「購入予定」→「ドットの冒険 64」の行の「買った」→ 入力の段で「保存」→「登録しました。購入予定から外しました」→ 購入予定に「ドットの冒険 64」がない →「一覧」の棚に「ドットの冒険 64」が見える
- [ ] **Step 2: 走らせる**：`mise exec -- bun run e2e:web -- search-wishlist`
- [ ] **Step 3: コミット**：`test(e2e): add search and wishlist flow`

### Task 6: PC版（Tauri）の E2E

**Files:**
- Modify: `src-tauri/Cargo.toml`（optional の依存 `tauri-plugin-wdio-webdriver = "=2.0.0-next.1"` と feature `webdriver`）、`src-tauri/src/lib.rs`、`package.json`（scripts `e2e:desktop:build`・`e2e:desktop`）
- Create: `e2e/desktop/build.ts`、`e2e/desktop/tauri.e2e.conf.json`、`e2e/desktop/wdio.conf.ts`、`e2e/desktop/specs/login-register.e2e.ts`
- Test: `tests/scripts/tauri-webdriver-feature.test.ts`

**Interfaces:**
- Consumes: Task 1 のすべて
- Produces: `bun run e2e:desktop:build`（`frontendEnv()` を環境に入れて `bunx tauri build --debug --no-bundle --features webdriver` を走らせる）、`bun run e2e:desktop`（`wdio run e2e/desktop/wdio.conf.ts`）

- [ ] **Step 1: 失敗するテストを書く**（`tests/scripts/tauri-webdriver-feature.test.ts`）：`src-tauri/Cargo.toml` を読み、`[features]` に `webdriver = ["dep:tauri-plugin-wdio-webdriver"]` があり、`default` に `webdriver` が入っておらず、`tauri-plugin-wdio-webdriver` が `optional = true`。`lib.rs` の `tauri_plugin_wdio_webdriver` の行の直前が `#[cfg(feature = "webdriver")]`
- [ ] **Step 2: 走らせて落ちるのを確かめる**：`bun run test --run tests/scripts/tauri-webdriver-feature.test.ts`
- [ ] **Step 3: Rust 側を実装する**。`cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` と、`--features webdriver` を付けた clippy、`cargo fmt --check`、`cargo test` を通す（先に `bun run build`）
- [ ] **Step 4: wdio を設定する**。`services: [["@wdio/tauri-service", { driverProvider: "embedded" }]]`、`capabilities: [{ browserName: "tauri", "tauri:options": { application: "src-tauri/target/debug/game-collection" } }]`（Windows は `.exe`）、`framework: "mocha"`、`maxInstances: 1`、`reporters: ["spec"]`、`mochaOpts.timeout: 60_000`。`onPrepare` で偽の中継役を `relayPort()` で起動し、アカウントを作って `process.env.E2E_ACCOUNT`（JSON）に入れる。`onComplete` でアカウントを消し、偽の中継役を止める
- [ ] **Step 5: テストを書く**（`login-register.e2e.ts`）：ログイン画面でメールとパスワードを入れて「ログイン」→ 棚に「星降る丘のレーサー」→ メニュー「登録」→ 探し方「番号」（PC版ではカメラがないので最初から番号のはず。押しても変わらない）→ JAN を入れて「探す」→「E2E 星のかけら」の「これを登録」→「保存」→「登録しました」→ メニュー「一覧」→ 棚に「E2E 星のかけら」
- [ ] **Step 6: 手元（Mac）で走らせる**：`mise exec -- bun run e2e:desktop:build && mise exec -- bun run e2e:desktop` が通る
- [ ] **Step 7: 配布用のビルドに入っていないことを確かめる**：`cargo tree --manifest-path src-tauri/Cargo.toml -e normal | grep wdio` が何も出さず、`--features webdriver` を付けると出る
- [ ] **Step 8: コミット**：`test(e2e): add desktop e2e with embedded webdriver (test builds only)`

### Task 7: CI のジョブと案内

**Files:**
- Modify: `.github/workflows/ci.yml`（ジョブ `e2e-web`・`e2e-desktop`）、`CLAUDE.md`（テストの表に E2E の2行、E2E のアカウントと偽の中継役の説明）、`README.md`（E2E の走らせ方。README にテストの節があれば）

- [ ] **Step 1: `e2e-web` を書く**：checkout（`persist-credentials: false`）→ mise-action（`install: false`）→ `mise install` → `bun install --frozen-lockfile` → Playwright のブラウザを `~/.cache/ms-playwright` にキャッシュ（キーは `bun.lock` のハッシュ）し、`bunx playwright install --with-deps chromium webkit` → Supabase を起動（`supabase.yml` と同じ `-x`）→ `bun run e2e:web` → 失敗したら `e2e/.output` を artifact に上げる → `supabase stop --no-backup`（`if: always()`）。`timeout-minutes: 25`
- [ ] **Step 2: `e2e-desktop` を書く**：mise → Tauri の依存（`rust.yml` と同じ apt の一覧）に `xvfb` を足す → rust-cache → `bun install` → Supabase を起動 → `bun run e2e:desktop:build` → `xvfb-run -a bun run e2e:desktop`（環境に `NO_AT_BRIDGE=1`）→ `supabase stop`。`timeout-minutes: 40`
- [ ] **Step 3: すぐにプッシュして CI を見る**：`git push -u origin HEAD` → `gh run watch`。落ちたらログから直して通るまで続ける
- [ ] **Step 4: CI の時間を測る**：main の直近の CI と、このブランチの CI の全体の時間（`gh run view --json createdAt,updatedAt`）とジョブごとの時間を比べ、プルリクエストの本文に書く
- [ ] **Step 5: 案内を書く**：`CLAUDE.md` のテストの表に「E2E（Web版）`mise exec -- bun run e2e:web`」「E2E（PC版）`mise exec -- bun run e2e:desktop:build && mise exec -- bun run e2e:desktop`」を足し、使い捨てのアカウント・偽の中継役・ポートの環境変数を数行で書く
- [ ] **Step 6: コミット・プッシュ**：`ci: run web and desktop e2e on linux`、`docs: describe how to run e2e`

### Task 8: 仕上げ

- [ ] `bun run lint`、`bun run typecheck`、`bun run format:check`、`bun run test --run`、`bun run test:integration`、Rust のテスト一式を通す
- [ ] `codex review --base main` で差分をレビューし、指摘に1件ずつ対応する
- [ ] Claude の最終レビュー（superpowers:requesting-code-review）
- [ ] プッシュしてプルリクエストを作る（本文に、確かめる流れ・偽の中継役・カメラの差し込み・CI の時間の延び・Codex の指摘で直さなかったもの）。Codex の自動レビューを待って対応し、`mergeable` を確かめる
