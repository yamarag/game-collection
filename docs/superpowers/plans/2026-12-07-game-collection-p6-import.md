# ゲーム管理アプリ P6（取り込み）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** スプレッドシートから書き出した CSV を選び、列を対応づけ、各行を取得元に1行ずつ問い合わせて「見つかった・候補が複数・見つからない」に分けて確かめ、すでに持っているものとの重なりを選んでから、まとめて登録できるようにする。

**Architecture:** 取り込み画面（`/import`）は「ファイル → 対応づけ → 問い合わせと確認 → 登録」の段を持つ。CSV の読み込み・列の対応づけ・問い合わせ結果の分類・登録先の決定は、画面に依存しない純粋な関数（`src/import/`）にしてテストする。問い合わせと登録の順次処理は、待ち時間（`sleep`）を引数で受け取る関数にし、偽の中継役と偽の時計でテストする。取り込みの途中の状態は、アプリ全体に置くプロバイダ（`ImportSessionProvider`）に持ち、ほかの画面へ移って戻っても続きから見られるようにする。登録は P4 の `saveRegistration` を1本ずつ呼ぶ。

**Tech Stack:** P4 と同じ（Vite＋React＋React Router、Tailwind CSS v4、shadcn/ui、TanStack Query、Vitest＋Testing Library）。新しい依存は足さない（CSV は自前の小さな読み込み処理、文字コードは標準の `TextDecoder`）。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「機能」のスプレッドシートからの取り込み、「データ」、「外部情報の取得と中継役」）。中継役の API は `docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md` の「Interfaces」（取り込みの使い方：`GET /lookup` は1秒以上あけて順に呼ぶ、`rate_limited` は待ってから同じ行をやり直す）。登録は `docs/superpowers/plans/2026-12-04-game-collection-p4-registration.md` の `saveRegistration`・`registrationTargets`。全体の順番は `2026-11-30-game-collection-roadmap.md` の P6。

## 着手前に確認したこと（2026-12-07 に確定）

1. **取り込みたいスプレッドシートの列は「ds/3ds」「タイトル」「パッケージ」「本数」「備考」**（持ち主が回答）。JAN の列はない。列名や値の書き方は決め打ちせず、画面で列と値を対応づける汎用の形にする。見出しから列を推測する初期値は、この5列が自動で当たるようにする
2. **対象はソフトだけ**（持ち主が選択）。ゲーム機は数が少ないので登録画面で入れる
3. **「パッケージ」の列は箱の有無**（持ち主が回答）。形態はすべてパッケージ版にし、状態と説明書は初期値（状態 3 普通、説明書なし）。初期値は対応づけの画面で変えられる。設計書の列（タイトル・機種・JAN・状態・箱・説明書・メモ）に「本数」を足す
4. **「本数」が2以上の行は、同じ内容の1本をその数だけ登録する**（持ち主が選択）。空なら1本、0ならその行は飛ばす
5. **似たタイトルの作品（別の機種の版）がある行は、初期値を「新しい作品」にする**（持ち主が選択）。似た作品は候補として出し、行ごとに「◯◯の別の版として追加」へ変えられる
6. **取得元の優先順は、P4 の `CollectionApi.fetchSourcePriority()` で読む**（イシュー #36 の2か所のうち、登録画面と同じ方。問い合わせを始めるたびに1回読む）。3か所目は作らない。プルリクエストの本文と #36 のコメントに書く
7. **P4 の登録の処理（`src/register/`、`src/collection/api.ts`、データベースの関数）は変えない**。登録は `saveRegistration` をそのまま使い、作った版の ID は `deps.api.registerSoftware` を包んで受け取る（P5 が同じ処理を同時に変えている可能性があるため）

## 設計書にない細部で、この計画で決めたこと

- 画面の入口は画面上部のメニューの「取り込み」（`/import`）。設計書のとおり PC 向けの画面なので、幅 600px 未満ではメニューに出さない（URL を開けば使える）
- 文字コードは、BOM があれば UTF-8、なければ UTF-8 として厳密に読み、読めなければ Shift_JIS で読む（Excel の CSV は Shift_JIS のことがある）
- CSV は RFC 4180 の形（カンマ区切り、`"` で囲んだ値の中のカンマ・改行・`""`）。1行目を見出しにする。空の行は無視する。行番号はスプレッドシートの行番号（見出しが1、データは2から）で示す
- 列の推測（見出しを `normalizeForSearch` で比べる）：タイトル＝「タイトル」「title」「作品」「名前」「商品名」、機種＝「機種」「ハード」「platform」「ds/3ds」のように機種の語を含む見出し、JAN＝「jan」「バーコード」、状態＝「状態」、箱＝「箱」「パッケージ」、説明書＝「説明書」、メモ＝「メモ」「備考」、本数＝「本数」「数」「数量」
- 機種の列は、出てきた値ごとに機種マスターの機種か「この値の行は取り込まない」を選ぶ。空の値も1つの値として選ぶ。推測は P4 の `matchPlatform`（名前・略称）と、中継役の `guessPlatform`（`relay/src/sources/normalize.ts`。Workers 専用の API を使わない）で行う。機種の列を選ばないときは、全行に当てる機種を1つ選ぶ。すべての値に選択がそろうまで次へ進めない
- 箱と説明書の列は、出てきた値ごとに「あり」「なし」を選ぶ。「○」「◯」「あり」「有」「yes」「true」「1」「済」は「あり」、「×」「なし」「無」「no」「false」「0」「-」と空は「なし」と推測し、どれでもなければ初期値にする
- 状態の列は「1〜5」の数字か「新品同様」「良い」「普通」「傷・汚れあり」「難あり」（`src/lib/condition.ts` の言葉）を読み、読めなければ初期値にする
- 本数は全角数字と末尾の「本」を許す。0〜99 の整数でなければ、その行は「本数が読めません」として取り込まない
- タイトルが空の行は取り込まない（確認の画面に理由と件数を出す）
- 問い合わせ：JAN があれば `jan`、なければ `title`（100文字まで。超える行は問い合わせず「見つからない」）。`platform` に機種マスターの名前、`sources` に優先順を付ける。`GET /lookup` は前の呼び出しを始めてから1秒（1000ms）以上あけて呼ぶ。候補がなく、どれかの取得元が `rate_limited` なら 5 秒待って同じ行をやり直す。中継役の `503`・`500`・通信の失敗も同じく 5 秒待ってやり直し、3回やり直しても失敗ならその行を「問い合わせに失敗」にして次へ進む。`401` は全体を止めて「ログインし直してください」と出す
- 分類：候補のうち、`matchPlatform` がその行の機種になるもの（なければ機種の分からない候補）を対象にする。対象が1件、または整えたタイトルが CSV のタイトルと同じ（`titleSimilarity` が 1）ものが1件なら「見つかった」、対象が2件以上なら「候補が複数」、0件なら「見つからない」。どの取得元も `error` で候補がなければ「問い合わせに失敗」
- 「候補が複数」の行は、候補から1つ選ぶか「候補を使わない（CSVの内容で登録）」か「飛ばす」を選ぶまで登録できない。まとめて「残りはCSVの内容で登録」にもできる。「問い合わせに失敗」の行は、もう一度問い合わせるか、CSV の内容で登録する
- 候補を使う行は、作品のタイトルを `cleanWorkTitle(候補のタイトル)`、JAN を候補の JAN（なければ CSV の JAN）、パッケージ画像を候補の画像、取得元を候補の取得元にする。候補を使わない行は CSV のタイトル・JAN、取得元は `manual`、画像なし
- 重なり：同じ JAN の版、または JAN のどちらかがない同じ機種の版で作品のタイトルが同じ（`titleSimilarity` が 1）ものを「すでに持っている版」とする。重なる行は「複数本として追加」か「飛ばす」を選ぶ。初期値は「飛ばす」（同じ CSV を2回取り込んでも増えないように）。まとめて切り替えるボタンも置く。購入予定にだけある版（1本もない版）は重なりとせず、その版に登録する
- ファイルの中で同じ版になる行（上の重なりと同じ決まり）は、最初の行で版を作り、後の行はその版に本数ぶん足す。確認の画面に「◯行目と同じ版」と出す
- 似たタイトルの作品は P4 の `registrationTargets` で出す（重なりの版を持つ作品は除く）。初期値は「新しい作品」
- 登録は1行ずつ、1本ずつ `saveRegistration` を呼ぶ（1本目で版を作り、2本目からはその版に足す）。パッケージ画像は新しい版を作るときだけ付け、保存に失敗しても登録は続ける（P4 と同じ）。行の登録に失敗したら理由を出して次の行へ進み、最後に「失敗した行をもう一度登録」できる。やり直しでは、すでに登録できた本数を飛ばす
- 中継役の URL がないときは問い合わせをせず、全行を CSV の内容で登録する（画面にその旨を出す）
- 取り込みの状態は `ImportSessionProvider`（`App.tsx` で `CollectionApiProvider`・`RelayApiProvider` の内側）に持つ。ほかの画面へ移っても問い合わせは続き、戻ると続きが見える。ログアウトしたら捨てる。問い合わせ中・登録中にページを閉じようとしたら、ブラウザの確認を出す（`beforeunload`）
- 登録が終わったら所持品を読み直し（`["collection"]` を無効にする）、登録した本数・飛ばした行・失敗した行を出す

## Global Constraints

- 利用者は自分だけ。データベースは P1 のテーブル定義と P4 の関数のまま使い、マイグレーションは足さない
- 中継役の API は P3 の「Interfaces」の形のまま使う。形を変える必要が出たら、先に持ち主に相談する
- 登録は P4 の `saveRegistration` を使う。P4 の登録の処理を変える必要が出たら、変えた内容をプルリクエストの本文に書く（P5 も使うため）
- 取得元の優先順は `CollectionApi.fetchSourcePriority()` で読む。優先順を読む処理をほかに作らない（イシュー #36）
- 状態は5段階（5 新品同様、4 良い、3 普通、2 傷・汚れあり、1 難あり）。取り込みはすべてパッケージ版
- JAN は8桁か13桁の数字（先頭の0を残す）
- 画面の文言は日本語。操作で配置がずれない。書体は Zen Maru Gothic の400と500だけ。部品は shadcn/ui。ライトとダークの両方。色は `src/styles.css` の変数だけ
- テストは外部につながずに通る（中継役は偽物、待ち時間は偽の `sleep`）。テストは `bun run test`（`bun test` は使わない）
- 開いているイシューは触らない。関わるものが見つかったら、そのイシューにコメントするか新しいイシューを作る

## Review Focus

1. Excel で保存した Shift_JIS の CSV を選ぶ：日本語のタイトルが化けずに読めるべき → Task 1 にテスト
2. 備考にカンマや改行を含む値（`"箱つぶれ, 説明書なし"`）がある：1つの値として読み、列がずれないべき → Task 1 にテスト
3. 同じ CSV を2回取り込む：2回目は全行が「すでに持っている版」になり、初期値の「飛ばす」で何も増えないべき → Task 4 にテスト
4. 問い合わせの途中で中継役が `rate_limited`・`503` を返す、またはログアウトして `401` を返す：前者は待ってやり直して行を失わず、後者は全体を止めて理由を出すべき → Task 3 にテスト
5. 登録の途中で1行が失敗し、「もう一度登録」を押す：すでに登録できた行と本数を二重に登録しないべき → Task 5 にテスト

---

## ファイル構成

```
src/
  import/csv.ts              decodeCsv、parseCsv
  import/mapping.ts          ImportField、guessColumns、distinctValues、guessPlatformValue、guessFlag、
                             parseConditionValue、parseCount、buildRows
  import/lookup.ts           classifyLookup、runLookups
  import/plan.ts             resolveRow、planImport
  import/register.ts         registerPlan
  import/session.ts          importReducer（取り込みの状態）
  import/ImportSessionContext.tsx   ImportSessionProvider、useImportSession（問い合わせと登録の実行）
  routes/ImportPage.tsx      /import（段をつなぐ）
  routes/import/FileStep.tsx, MappingStep.tsx, ReviewStep.tsx, CandidateDialog.tsx, ResultStep.tsx
  routes/AppShell.tsx        メニューに「取り込み」（600px 未満では出さない）
  App.tsx                    /import、ImportSessionProvider
src/test/fixtures/import/    shift_jis.csv（見本）
```

---

### Task 1: CSV の文字コードと読み込み

**Files:**
- Create: `src/import/csv.ts`, `src/test/fixtures/import/shift_jis.csv`（「タイトル,ds/3ds」「星のカービィ,DS」を Shift_JIS で保存したもの。`iconv -f UTF-8 -t SHIFT_JIS` で作る）
- Test: `src/import/csv.test.ts`

**Interfaces:**
- Produces:
  - `decodeCsv(bytes: ArrayBuffer): string` — BOM（EF BB BF）があれば外して UTF-8。なければ `new TextDecoder("utf-8", { fatal: true })`、失敗したら `new TextDecoder("shift_jis")`
  - `parseCsv(text: string): string[][]` — RFC 4180。`\r\n`・`\n`・`\r` の改行、`"` で囲んだ値の中のカンマ・改行・`""`。値の前後の空白は消す。すべての値が空の行は除く

- [ ] **Step 1: Write the failing tests**

```ts
test("UTF-8（BOM あり・なし）を読む", ...);               // "タイトル\n星" → 同じ文字列
test("Shift_JIS の見本を読む", ...);                       // fixture → "タイトル,ds/3ds\r\n星のカービィ,DS\r\n"
test("囲んだ値の中のカンマ・改行・二重の引用符", () => {
  expect(parseCsv('a,b\n"x, y","1行目\n2行目"\n"say ""hi""",z')).toEqual([
    ["a", "b"], ["x, y", "1行目\n2行目"], ['say "hi"', "z"],
  ]);
});
test("CRLF と末尾の改行、空の行を除く", () => {
  expect(parseCsv("a,b\r\n1,2\r\n,\r\n\r\n")).toEqual([["a", "b"], ["1", "2"]]);
});
test("値の前後の空白を消す", () => expect(parseCsv(" a , b ")).toEqual([["a", "b"]]));
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import/csv.test.ts` / Expected: FAIL（モジュールがない）
- [ ] **Step 3: 上の Interfaces どおりに実装する**（1文字ずつ見る状態機械。引用符の中か外かだけを持つ）
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: read CSV files exported from spreadsheets, in UTF-8 or Shift_JIS"`

### Task 2: 列と値の対応づけ

**Files:**
- Create: `src/import/mapping.ts`
- Test: `src/import/mapping.test.ts`

**Interfaces:**
- Consumes: `matchPlatform`（`src/register/matching.ts`）、`guessPlatform`（`relay/src/sources/normalize.ts`）、`normalizeForSearch`、`CONDITION_LABELS` など `src/lib/condition.ts` の言葉、`Platform`・`Condition`
- Produces:
  - `type ImportField = "title" | "platform" | "jan" | "condition" | "box" | "manual" | "memo" | "count"`、`IMPORT_FIELDS: readonly ImportField[]`（この順で画面に並べる）、`FIELD_LABELS: Record<ImportField, string>`（タイトル・機種・JAN・状態・箱・説明書・メモ・本数）
  - `type ColumnMapping = Record<ImportField, number | null>`（列の番号）
  - `guessColumns(header: string[]): ColumnMapping` — 上の「列の推測」。1つの列は1つの項目にだけ当てる（先に当たった項目が取る。順は `IMPORT_FIELDS`）
  - `distinctValues(rows: string[][], column: number): string[]` — 出てきた順、空は `""`、前後の空白を消して比べる
  - `guessPlatformValue(value: string, platforms: Platform[]): string | null` — `matchPlatform(platforms, { platformName: guessPlatform(value), rawPlatform: value })`
  - `guessFlag(value: string): boolean | null`
  - `parseConditionValue(value: string): Condition | null`
  - `parseCount(value: string): number | null` — 空は 1、読めなければ `null`
  - `type MappingOptions = { columns: ColumnMapping; platformValues: Record<string, string | null>; defaultPlatformId: string | null; flagValues: { box: Record<string, boolean>; manual: Record<string, boolean> }; defaults: { condition: Condition; hasBox: boolean; hasManual: boolean } }` — `platformValues` の `null` は「この値の行は取り込まない」
  - `type ImportRow = { rowNumber: number; title: string; platformId: string; jan: string | null; condition: Condition; hasBox: boolean; hasManual: boolean; memo: string; count: number }`
  - `type RejectedRow = { rowNumber: number; title: string; reason: string }`
  - `buildRows(records: string[][], options: MappingOptions): { rows: ImportRow[]; rejected: RejectedRow[] }` — `records` は見出しを除いたデータの行。JAN は `normalizeJan`（`relay/src/sources/normalize.ts`）で直し、直せなければ `null`
  - `mappingReady(options: MappingOptions, records: string[][]): boolean` — タイトルの列があり、機種の列があればすべての値に選択（`platformValues` にキーがある）、なければ `defaultPlatformId` がある

- [ ] **Step 1: Write the failing tests**

```ts
test("持ち主の CSV の見出しを推測する", () => {
  expect(guessColumns(["ds/3ds", "タイトル", "パッケージ", "本数", "備考"])).toEqual({
    platform: 0, title: 1, box: 2, count: 3, memo: 4, jan: null, condition: null, manual: null,
  });
});
test("英語の見出しと、1つの列を2つの項目に当てない", ...);  // ["Title","Platform","JAN"]、["箱・説明書"] は box だけ
test("機種の値を推測する：ds → ニンテンドーDS、3DS → ニンテンドー3DS、知らない値は null", ...);
  // platforms に { id: "ds", name: "ニンテンドーDS", shortLabel: "DS" }, { id: "3ds", name: "ニンテンドー3DS", shortLabel: "3DS" }
test("guessFlag：○・あり・1 は true、×・なし・空 は false、ほかは null", ...);
test("parseConditionValue：'4'・'良い'・'4 良い' は 4、'6'・'きれい' は null", ...);
test("parseCount：''→1、'２'→2、'3本'→3、'0'→0、'-1'・'たくさん'・'100'→null", ...);
test("buildRows：本数・箱・既定値・飛ばす値・空のタイトル・0本・読めない本数", () => {
  // records: [["DS","星","○","2","美品"],["3DS","月","","",""],["GBA","太陽","○","1",""],
  //           ["DS","","○","1",""],["DS","雲","×","0",""],["DS","雨","×","many",""]]
  // platformValues: { DS: "ds", "3DS": "3ds", GBA: null }
  // → rows: [{ rowNumber: 2, title: "星", platformId: "ds", hasBox: true, count: 2, memo: "美品", condition: 3, hasManual: false, jan: null },
  //          { rowNumber: 3, title: "月", platformId: "3ds", hasBox: false, count: 1, ... }]
  // → rejected: [{ rowNumber: 4, reason: "取り込まない機種" }, { rowNumber: 5, reason: "タイトルが空" },
  //              { rowNumber: 6, reason: "本数が0" }, { rowNumber: 7, reason: "本数が読めません" }]
});
test("mappingReady：機種の値に選択がない、タイトルの列がない、機種の列も既定の機種もない → false", ...);
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import/mapping.test.ts` / Expected: FAIL
- [ ] **Step 3: 上の Interfaces どおりに実装する**
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: map CSV columns and values to software fields"`

### Task 3: 取得元への順次問い合わせと分類

**Files:**
- Create: `src/import/lookup.ts`
- Test: `src/import/lookup.test.ts`

**Interfaces:**
- Consumes: `ImportRow`（Task 2）、`RelayApi`・`RelayError`（`src/relay/client.ts`）、`LookupResponse`・`Candidate`・`SourceId`、`matchPlatform`・`titleSimilarity`
- Produces:
  - `type LookupResult = { status: "found"; candidates: Candidate[] } | { status: "multiple"; candidates: Candidate[] } | { status: "not_found" } | { status: "error"; message: string }` — `found` の `candidates` は1件。`multiple` は対象の候補（タイトルが同じものを先に）
  - `classifyLookup(response: LookupResponse, row: ImportRow, platforms: Platform[]): LookupResult`
  - `LOOKUP_INTERVAL_MS = 1000`、`RETRY_WAIT_MS = 5000`、`MAX_RETRIES = 3`
  - `class LookupStopped extends Error { reason: "unauthorized" }`（`401` のとき投げる）
  - `runLookups(opts: { rows: ImportRow[]; platforms: Platform[]; relay: RelayApi; sources: SourceId[]; sleep: (ms: number) => Promise<void>; now: () => number; signal: AbortSignal; onResult: (rowNumber: number, result: LookupResult) => void }): Promise<void>` — `rows` を順に問い合わせ、1行ごとに `onResult`。`signal` が中断されたら次の行の前で止まる（例外にしない）。`401` は `LookupStopped` を投げる

- [ ] **Step 1: Write the failing tests**

```ts
// classifyLookup（行の機種は "ds"、platforms は DS・3DS）
test("同じ機種の候補が1件なら found", ...);
test("同じ機種の候補が複数でも、タイトルが同じものが1件なら found", ...);
test("同じ機種の候補が複数なら multiple（タイトルが同じものが先）", ...);
test("別の機種の候補しかなければ not_found、機種の分からない候補は対象にする", ...);
test("候補がなく、取得元がすべて error なら error", ...);

// runLookups（偽の relay.lookup、偽の sleep は待った ms を記録して即座に解決、now は偽の時計）
test("JAN があれば jan、なければ title で、platform と sources を付けて順に呼ぶ", ...);
test("前の呼び出しを始めてから 1000ms あける", ...);         // sleep に [1000 - 経過] が渡る
test("rate_limited で候補がなければ 5000ms 待って同じ行をやり直す", ...);
test("503 を3回やり直しても失敗なら error にして次の行へ進む", ...);
test("401 なら LookupStopped を投げ、後の行は呼ばない", ...);
test("100文字を超えるタイトルは呼ばずに not_found", ...);
test("中断したら次の行の前で止まる", ...);
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import/lookup.test.ts` / Expected: FAIL
- [ ] **Step 3: 上の Interfaces と「設計書にない細部」の問い合わせ・分類どおりに実装する**
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: look up CSV rows one by one at the relay, respecting its rate limit"`

### Task 4: 登録する内容と登録先の決定（重なり・ファイル内の同じ版・似た作品）

**Files:**
- Create: `src/import/plan.ts`
- Test: `src/import/plan.test.ts`

**Interfaces:**
- Consumes: `ImportRow`、`LookupResult`、`registrationTargets`・`titleSimilarity`・`cleanWorkTitle`、`Collection`
- Produces:
  - `type CandidateChoice = number | "csv" | "skip" | null` — 候補の番号、CSV の内容で登録、飛ばす、未選択。`found` の行の初期値は `0`、`not_found`・`error` は `"csv"`、`multiple` は `null`
  - `type RowDecision = { candidate: CandidateChoice; duplicate: "add" | "skip"; workId: string | null }` — `duplicate` の初期値は `"skip"`、`workId`（似た作品の別の版として追加する先）の初期値は `null`（新しい作品）
  - `type ResolvedRow = { title: string; platformId: string; jan: string | null; source: SourceId | "manual"; sourceRef: string | null; imageUrl: string | null }`
  - `resolveRow(row: ImportRow, lookup: LookupResult | undefined, choice: CandidateChoice): ResolvedRow | null` — `null` は未選択か飛ばす
  - `type PlannedRow = { rowNumber: number; resolved: ResolvedRow | null; action: { kind: "unresolved" } | { kind: "skip"; reason: string } | { kind: "register"; target: { kind: "edition"; editionId: string; workTitle: string } | { kind: "work"; workId: string; title: string } | { kind: "new" } | { kind: "row"; rowNumber: number } }; duplicate: { editionId: string; workTitle: string; copies: number } | null; similarWorks: { workId: string; title: string }[] }`
  - `planImport(collection: Collection, rows: ImportRow[], lookups: Record<number, LookupResult>, decisions: Record<number, RowDecision>): PlannedRow[]`
  - `isSameEdition(a: { platformId: string; jan: string | null; title: string }, b: same): boolean` — 同じ JAN、または同じ機種でどちらかの JAN がなくタイトルが同じ（`titleSimilarity === 1`）

- [ ] **Step 1: Write the failing tests**（`src/collection/testHelpers.ts` の `work` で所持品を作る）

```ts
test("found は候補のタイトル（機種の語を除く）・JAN・画像・取得元、csv は CSV の内容と manual", ...);
test("同じ JAN の版があれば duplicate が付き、初期値は skip（理由「すでに持っています」）", ...);
test("JAN がなくても、同じ機種でタイトルが同じ版は重なり。別の機種なら重ならない", ...);
test("JAN が両方あって違えば、タイトルが同じでも重ならない", ...);
test("duplicate を add にすると、その版への登録になる", ...);
test("購入予定にだけある版（1本もない）は重なりにせず、その版に登録する", ...);
test("似たタイトルの作品は similarWorks に出し、初期値は new、workId を選ぶと work", ...);
test("ファイルの中で同じ版になる後の行は、最初の行への row になる", ...);
test("最初の行を飛ばしたら、後の行がその版を作る", ...);
test("multiple で未選択なら unresolved、skip なら skip", ...);
test("同じ CSV の2回目：前回の登録が所持品にあれば全行が skip", ...);  // Review Focus 3
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import/plan.test.ts` / Expected: FAIL
- [ ] **Step 3: 上の Interfaces どおりに実装する**（`similarWorks` は `registrationTargets` の `kind: "work"` から。重なりの版を持つ作品は除く）
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: decide what each imported row registers, and where"`

### Task 5: まとめて登録する

**Files:**
- Create: `src/import/register.ts`
- Test: `src/import/register.test.ts`

**Interfaces:**
- Consumes: `PlannedRow`・`ImportRow`（Task 2・4）、`saveRegistration`・`RegistrationDraft`（`src/register/save.ts`。変えない）、`CollectionApi`、`RelayApi`
- Produces:
  - `type RowProgress = { registered: number; editionId: string | null; error: string | null; coverFailed: boolean }`
  - `registerPlan(opts: { api: CollectionApi; relay: RelayApi | null; plan: PlannedRow[]; rows: ImportRow[]; progress: Record<number, RowProgress>; signal: AbortSignal; onProgress: (rowNumber: number, progress: RowProgress) => void }): Promise<void>` — `action.kind === "register"` の行を順に。行の `count` から `progress[rowNumber].registered` を引いた本数を、1本ずつ `saveRegistration` で登録する。1本目の対象は `action.target`（`row` なら、その行の `progress.editionId`。まだなければ「◯行目が登録できなかったため登録できません」）、2本目からは `{ kind: "edition", editionId }`。`editionId` は `deps.api` の `registerSoftware` を包んで受け取る。失敗した行は `error` を入れて次の行へ。`signal` が中断されたら次の1本の前で止まる
  - 下書き（`RegistrationDraft`）：`kind: "soft"`、`title`・`edition: { platformId, editionName: null, jan }`・`source`・`sourceRef` は `resolved` から、`copy: { format: "package", condition, hasBox, hasManual, memo }`、`cover` は `imageUrl` があれば `{ kind: "url", url }`、`photos: []`

- [ ] **Step 1: Write the failing tests**（偽の `CollectionApi`。`registerSoftware` は呼ばれるたびに新しい版の ID を返す）

```ts
test("本数2の新しい作品：1本目は new、2本目はその版に足す", ...);
test("row の行は、最初の行が作った版に足す", ...);
test("候補の画像を cover に渡し、edition への追加では渡さない", ...);
test("1行が失敗しても次の行へ進み、error を記録する", ...);
test("やり直し：registered が 1 の本数2の行は、残りの1本だけをその版に足す", ...);  // Review Focus 5
test("中断したら次の1本の前で止まる", ...);
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import/register.test.ts` / Expected: FAIL
- [ ] **Step 3: 上の Interfaces どおりに実装する**
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: register planned rows copy by copy through the P4 registration"`

### Task 6: 取り込みの状態と実行（ほかの画面へ移っても続く）

**Files:**
- Create: `src/import/session.ts`, `src/import/ImportSessionContext.tsx`
- Modify: `src/App.tsx`（`ImportSessionProvider` を `RelayApiProvider` の内側に置く）
- Test: `src/import/session.test.ts`, `src/import/ImportSessionContext.test.tsx`

**Interfaces:**
- Consumes: Task 1〜5 のすべて、`useCollectionApi`・`useCollection`、`useRelayApi`、`useAuth`
- Produces:
  - `type ImportState = { step: "file" } | { step: "mapping"; fileName: string; header: string[]; records: string[][]; options: MappingOptions } | { step: "review"; fileName: string; rows: ImportRow[]; rejected: RejectedRow[]; lookups: Record<number, LookupResult>; decisions: Record<number, RowDecision>; progress: Record<number, RowProgress>; phase: "lookup" | "paused" | "ready" | "registering" | "done"; message: string | null }`
  - `importReducer(state, action)`。action：`loaded`（ファイルを読んだ。`guessColumns` と値の推測で `options` を作る）、`options`、`start`（`buildRows` して review へ）、`lookup`（1行の結果。`decisions` の `candidate` の初期値も入れる）、`phase`、`decide`（1行の決定を変える）、`decideAll`（`{ duplicate }` か `{ unresolved: "csv" }`）、`progress`、`stopped`（理由の文を出して paused）、`reset`
  - `ImportSessionProvider({ children })`、`useImportSession(): { state; dispatch; chooseFile(file: File): Promise<void>; startLookups(rowNumbers?: number[]): void; pause(): void; register(): void }` — `startLookups` は優先順を `api.fetchSourcePriority()` で読んでから `runLookups`（引数がなければまだ結果のない行、あれば指定の行）。中継役がなければ問い合わせず全行を `not_found` にして ready。`register` は `planImport` してから `registerPlan`、終わったら `["collection"]` を無効にして done。ログアウトしたら `reset`。問い合わせ中・登録中は `beforeunload` で確認を出す
  - `chooseFile` は `decodeCsv`・`parseCsv`。見出しだけ・空なら「データの行がありません」を出す

- [ ] **Step 1: Write the failing tests**

```ts
// session.test.ts
test("loaded で持ち主の見出しから列と機種の値を推測する", ...);
test("lookup の結果で、found は候補 0、multiple は未選択、not_found は csv が初期値になる", ...);
test("decideAll で、未選択の行をすべて csv に、重なる行をすべて add にする", ...);

// ImportSessionContext.test.tsx（偽の CollectionApi・RelayApi、vi.useFakeTimers で 1000ms を進める）
test("問い合わせは fetchSourcePriority の順で、1行ずつ進む", ...);
test("取り込みの画面から離れて戻っても（プロバイダの子を差し替えても）続きが見える", ...);  // Review Focus 4 の前提
test("401 で止まり、理由を出して paused になる", ...);
test("中継役がなければ問い合わせず、全行を csv で ready にする", ...);
test("登録が終わったら collection を無効にして done", ...);
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/import` / Expected: FAIL
- [ ] **Step 3: 上の Interfaces どおりに実装する**（実行中の処理は `useRef` の `AbortController` で持ち、`pause` と `reset` で中断する。`sleep` は `setTimeout` を `signal` で解除できる形にする）
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: keep an import session running across screens"`

### Task 7: 取り込み画面

**Files:**
- Create: `src/routes/ImportPage.tsx`, `src/routes/import/FileStep.tsx`, `src/routes/import/MappingStep.tsx`, `src/routes/import/ReviewStep.tsx`, `src/routes/import/CandidateDialog.tsx`, `src/routes/import/ResultStep.tsx`
- Modify: `src/App.tsx`（`/import` の Route）, `src/routes/AppShell.tsx`（「取り込み」。`max-[600px]:hidden`）, `DESIGN.md`（「取り込み」の節とメニュー）
- Test: `src/routes/ImportPage.test.tsx`, `src/routes/AppShell.test.tsx`

**Interfaces:**
- Consumes: Task 6 の `useImportSession`、`PlatformBadge`、`CandidateImage`（`src/routes/register/`）、`SourceCredits`、`CONDITION_LABELS`
- Produces（画面。幅は 960px の1列。登録画面と同じ見出し・余白）:
  - ファイル：説明（列の対応づけは次の画面で選べること、UTF-8・Shift_JIS のどちらでもよいこと）と「CSV ファイルを選ぶ」（`<input type="file" accept=".csv,text/csv">`）
  - 対応づけ：項目ごとに列を選ぶ（`select`。「なし」を含む）。機種の値ごとの選択（値・件数・機種の `select`、「この値の行は取り込まない」を含む）、機種の列がなければ全行の機種。箱・説明書の値ごとの「あり／なし」。空のときの状態・箱・説明書の初期値。先頭5行の見本（対応づけた後の内容）。「問い合わせを始める」（`mappingReady` まで押せない）と「ファイルを選び直す」
  - 問い合わせと確認：進み具合（「120 / 300 行」と細いバー、中断・再開）、件数のタブ（すべて・見つかった・候補が複数・見つからない・すでに持っている・失敗・取り込まない）、行の表（行番号、CSV のタイトルと機種、結果、登録する内容（画像・タイトル・機種のバッジ・取得元。押すと `CandidateDialog`）、登録先（重なる行は「複数本として追加／飛ばす」、似た作品がある行は「新しい作品／◯◯の別の版」、ファイル内の同じ版は「◯行目と同じ版」）、本数）。まとめての操作（「重なる行をすべて追加／すべて飛ばす」「未選択の行をCSVの内容で登録」「失敗した行をもう一度問い合わせる」）。取得元のクレジット。「◯本を登録する」（未選択の行があるか問い合わせ中は押せない。理由を横に出す）
  - 結果：登録した本数、飛ばした行、失敗した行（行番号・理由）、パッケージ画像を保存できなかった行。「失敗した行をもう一度登録」「一覧を見る」「別のファイルを取り込む」
  - 配置がずれないよう、進み具合の行と件数のタブは高さを固定し、数字は `tabular-nums`

- [ ] **Step 1: Write the failing tests**（`src/test/collectionProviders.tsx` に倣い、偽の API・中継役で `AppRoutes` を描く。ファイルは `userEvent.upload` で `new File([csv], "games.csv")`）

```ts
test("持ち主の形の CSV を選ぶと、列が推測され、問い合わせを始められる", ...);
test("推測できない機種の値があると、選ぶまで問い合わせを始められない", ...);
test("問い合わせの結果を、見つかった・候補が複数・見つからないに分けて出す", ...);
test("候補が複数の行は、ダイアログで選ぶまで登録できない", ...);
test("重なる行は初期値で飛ばし、「すべて追加」で登録の本数が増える", ...);
test("登録すると結果に登録した本数と失敗した行を出す", ...);
test("メニューに「取り込み」がある", ...);   // AppShell.test.tsx
```

- [ ] **Step 2: Run tests to verify they fail** — Run: `bun run test --run src/routes/ImportPage.test.tsx src/routes/AppShell.test.tsx` / Expected: FAIL
- [ ] **Step 3: 上の Produces どおりに画面を作る**（frontend-design と `DESIGN.md` に沿う。新しい色は足さない）
- [ ] **Step 4: Run tests to verify they pass** — Expected: PASS
- [ ] **Step 5: 手元で動かして確かめる**（`bun run dev`。持ち主の形の見本 CSV を作って選び、中継役なしで「CSV の内容で登録」まで通す。ライトとダーク、幅 1280px と 600px 未満）
- [ ] **Step 6: Commit** — `git commit -m "feat: add the import screen"`

### Task 8: 仕上げ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「P6（取り込み）の計画で確定したこと」を足す）

- [ ] **Step 1: すべてのチェックを通す** — Run: `bun run lint && bun run typecheck && bun run format && bun run test --run && bun run --cwd relay test --run` / Expected: すべて PASS（データベースは変えていないが、手元の Supabase が動いていれば `bun run test:integration` も）
- [ ] **Step 2: 設計書に確定したことを書き、コミット** — `git commit -m "docs: record what the P6 plan settled"`
- [ ] **Step 3: 手元の Codex でレビュー** — Run: `codex review --base main`。指摘は1件ずつ判断する。直すものは直してテストを走らせ直してコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く
- [ ] **Step 4: Claude の最終レビュー**（superpowers:requesting-code-review）
- [ ] **Step 5: イシュー #36 にコメント** — 取り込みは `CollectionApi.fetchSourcePriority()`（P4 の方）を使ったこと
- [ ] **Step 6: プッシュしてプルリクエストを作る** — 本文に、#36 で使った方、P4 の登録の処理を変えていないこと（または変えた内容）、P5 と重なりうるファイル（`src/App.tsx`・`src/routes/AppShell.tsx` のメニュー）、本物の取得元での確認はイシュー #23 で行うことを書く。CI と Codex の自動レビューを待ち、指摘に1件ずつ対応する。`gh pr view <番号> --json mergeable` でコンフリクトを確かめる
