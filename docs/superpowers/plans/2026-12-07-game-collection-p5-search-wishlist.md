# ゲーム管理アプリ P5（検索と購入予定）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** お店で iPhone から、タイトルかバーコードで所持品と購入予定をまとめて検索し、「持っています」「購入予定」「まだ持っていません」を色で見分けられるようにする。購入予定のタブで、ほしいものを追加・絞り込み・メモ・削除でき、「買った」から登録画面に進んで登録すると購入予定から外れるようにする。

**Architecture:** 検索は外部の取得元を使わず、P2 の `useCollection` で読んだコレクションの中を画面側で探す（P2 の `normalizeForSearch`、P4 の `normalizeJanInput`）。購入予定の追加は P4 の登録画面（探す → 候補）をそのまま使い、入力の段だけ購入予定用の欄にする。購入予定の追加・削除・「買った」での登録は、複数の行を変えるのでデータベースの関数（`security invoker`）で1回の処理にする。「買った」は P4 の `register_software` を中で呼び、続けて購入予定を外す。

**Tech Stack:** P4 と同じ（Vite＋React＋React Router、Tailwind CSS v4、shadcn/ui、TanStack Query、Vitest＋Testing Library、Supabase＋pgTAP）。アイコンは既存の `lucide-react`。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「機能」のiPhoneの検索・購入予定リスト、「データ」の購入予定、「画面とデザインの方針」）。全体の順番は `2026-11-30-game-collection-roadmap.md` の P5。P4 の登録は `2026-12-04-game-collection-p4-registration.md`。

## 着手前に確認したこと（2026-12-07 に確定。iPhone 幅の見本を見て持ち主が選択）

1. **メニュー**：600px 未満では画面下にタブ（「検索」「購入予定」「登録」「一覧」「設定」、アイコンと文字）を置き、上部の見出しのメニューは隠す。600px 以上は上部のメニューを「一覧」「検索」「購入予定」「登録」「設定」にする
2. **色分け**：状態の色を3つ足す。持っています＝緑、購入予定＝琥珀、まだ持っていません＝灰（点線の枠）。`DESIGN.md` の「色を持つのは藍と機種の9色だけ」に、この3色を書き足す
3. **「買った」**：購入予定の版に1本足すのを選んだ状態で登録の入力画面を開く。違う版（限定版など）を買ったときのために「同じ作品の別の版として登録」も選べる。どちらでも、保存したら購入予定から外す
4. **検索画面は PC の幅でも出す**（PC は番号入力・USB のバーコードリーダーで JAN を探せる）

## 設計書にない細部で、この計画で決めたこと

- 購入予定はソフトだけ（`wishlist_items` は版を指すため）。ゲーム機は検索には出すが、購入予定には入れられない
- 検索の欄は1つ（「タイトルかJAN」）。`normalizeJanInput` が8桁・13桁の数字と判断したら JAN、それ以外はタイトルの部分一致（かな／全角半角を無視）。打つたびに結果を出し直す。条件は URL の `?q=` に持ち、詳細から戻っても残る。カメラが使える端末では欄の横に「カメラで読む」ボタンを置き、読めた JAN を欄に入れる
- 検索の結果は作品（ゲーム機は機種の情報）ごとに1行。タイトル検索では作品全体を見て、手元の本数と機種のバッジ、購入予定の版（「購入予定 PS5」）を出す。JAN 検索では、その JAN の版だけを見る（この版を何本持っているか、購入予定か）。1本以上あれば「持っています」、なければ「購入予定」。持っているものは詳細へ、購入予定だけのものは購入予定のタブへ進む
- 結果が0件のときは「まだ持っていません」と出し、「登録する」（`/register?jan=…` または `?title=…`）と「購入予定に追加」（`/wishlist/new?jan=…` または `?title=…`）を出す。登録画面はその JAN・タイトルですぐ取得元に問い合わせる（中継役がなければ、その JAN・タイトルを入れた手入力の画面を開く）
- 購入予定の追加は `/wishlist/new`。登録画面と同じ「探す → 候補」の後、入力の段で、登録先（同じ JAN の版・似たタイトルの作品・新しい作品）、タイトル、機種、版の名前、JAN、パッケージ画像、メモを入れる。保存したら購入予定のタブに戻る（連続では追加しない）
- 登録先がすでに1本以上ある版なら「もう持っています（◯本）。それでも購入予定に追加できます。」と出す。すでに購入予定に入っている版は選べず、「（もう購入予定に入っています）」と出す。データベースの関数も、同じ版を2回入れようとしたら新しい行を作らず、今の行を返す
- 購入予定のタブ（`/wishlist`）：追加した日時が新しい順に、パッケージ画像（版の画像、なければ作品の代表画像）・タイトル・機種のバッジ・版の名前・メモ・「買った」を1行ずつ並べる。その版を1本以上持っていれば「もう持っています」を出す。上に機種の絞り込み（あるものだけ。複数選べ、どれかに当てはまれば出す。件数つき。URL の `?platform=`）。行の「編集」でメモを直すダイアログを開き、その中に「購入予定から外す」を置く
- 購入予定から外すと、その版に1本もなく、ほかに購入予定にもなければ版を消し、版がなくなった作品も消す（P2 の `delete_copy` と同じ考え方）
- 「買った」は `/register?wishlist=<購入予定のID>`。種類はソフトに固定し、登録先は「「◯◯」◯◯（購入予定にある版）として登録」（初期値）と「「◯◯」の別の版として追加」の2つだけ（「新しい作品として登録」は出さない）。別の版の機種の初期値は購入予定の版の機種。保存したら購入予定のタブに戻り、「登録しました。購入予定から外しました」と出す。購入予定がほかの画面で消されていたら「購入予定が見つかりません。ほかの画面で消された可能性があります。」
- 状態の色の変数：`--status-owned`・`--status-owned-soft`、`--status-wish`・`--status-wish-soft`、`--status-none`・`--status-none-soft`（ライトとダークの両方）。結果の行は `-soft` の地に、`--status-*` の文字の札（「持っています」など）を置く
- 下のタブは `position: fixed`、高さ 56px＋`env(safe-area-inset-bottom)`。600px 未満では `main` の下に同じ高さの余白を足し、中身が隠れないようにする

## Global Constraints

- 利用者は自分だけ。新しいデータベースの関数は `language plpgsql security invoker set search_path = ''` で、行レベルセキュリティの中で動かす。実行権は `authenticated` だけに付け、`public`・`anon` から外す
- P1 のテーブル定義は変えない（P6 と同時に進めているため）。足すのは関数のマイグレーションだけ
- P4 の登録の処理（`register_software`・`register_console`、`CollectionApi.registerSoftware`・`registerConsole`、`saveRegistration`、`registrationTargets`）は P6 も使う。形を変えず、足すだけにする（任意の項目・新しい関数）。足したものはプルリクエストの本文の「P4 の登録の処理に足したもの」に書く
- P2 の一覧・検索（`normalizeForSearch`、`consoleTitle`、`workImageKey`、`compareTitles`）と P4 の部品（`normalizeJanInput`、`BarcodeScanner`、`canUseCamera`、`registrationTargets`、`uploadImageSource`、`CoverPicker`）を使い、同じ処理を作り直さない
- 購入予定は所持品の一覧・件数・絞り込みに混ぜない（`toShelfItems` は今のまま、1本以上あるものだけ）
- 画面の文言は日本語。操作で配置がずれない。書体は Zen Maru Gothic の400と500だけ。部品は shadcn/ui。ライトとダークの両方。iPhone の幅で片手で押せる大きさ（ボタンの高さ44px以上）
- テストは外部につながずに通る。テストは `bun run test`（`bun test` は使わない）
- 開いているイシューは触らない。特に #17（iPhone で一覧の左メニューが並ぶ）は含めない。関わるものが見つかったら、そのイシューにコメントするか新しいイシューを作る

## Review Focus

1. 「買った」を押した後、別の画面（PC など）でその購入予定が消されていた：何も登録せず、理由を出すべき → Task 1（`P0002`）と Task 7 にテスト
2. 違う版を買った（「別の版として追加」）：新しい版に1本ができ、購入予定の版は1本もなければ消え、作品は残るべき → Task 1 にテスト
3. 購入予定にだけある版の JAN をバーコードで読む：「まだ持っていません」ではなく「購入予定」と出るべき。持っている版の JAN なら「持っています」と本数 → Task 3 にテスト
4. 同じ版を購入予定に2回入れようとする（2つの端末から同時に、など）：行は1つのままであるべき → Task 1・Task 6 にテスト
5. 1本ある版を購入予定から外す：版と作品は所持品として残り、一覧も詳細も変わらないべき → Task 1 にテスト

---

## ファイル構成

```
supabase/
  migrations/20261207000000_wishlist_functions.sql   add_wishlist_item・delete_wishlist_item・register_purchase
  tests/22_wishlist_functions.test.sql
src/
  collection/types.ts, api.ts          WishlistItem、Collection.wishlist、購入予定の API、registerPurchase
  search/search.ts                     parseSearchInput、searchCollection
  wishlist/entries.ts                  wishlistEntries、wishlistPlatformCounts
  wishlist/save.ts                     saveWishlistItem
  register/save.ts                     wishlistItemId（任意）、uploadCover を export
  styles.css                           状態の色
  components/collection/CoverArt.tsx   size="mini"
  routes/SearchPage.tsx                /search
  routes/WishlistPage.tsx              /wishlist
  routes/wishlist/WishlistItemDialog.tsx  メモの編集と削除
  routes/register/fields.tsx           FormStep から切り出した TextField・PlatformField・Section・TargetChoice
  routes/register/WishFormStep.tsx     購入予定の入力の段
  routes/register/FormStep.tsx         purchase（「買った」）
  routes/RegisterPage.tsx              purpose（own・wish）、?jan・?title・?wishlist
  routes/AppShell.tsx                  上部のメニューと下のタブ
  App.tsx                              /search・/wishlist・/wishlist/new
tests/integration/wishlist-api.test.ts
```

---

### Task 1: 購入予定のデータベースの関数

**Files:**
- Create: `supabase/migrations/20261207000000_wishlist_functions.sql`, `supabase/tests/22_wishlist_functions.test.sql`

**Interfaces:**
- Produces（どれも `security invoker`。`public`・`anon` から実行権を外し、`authenticated` に付ける）:
  - `public.add_wishlist_item(p_work_id uuid, p_title text, p_edition_id uuid, p_platform_id uuid, p_edition_name text, p_jan text, p_image_key text, p_source text, p_source_ref text, p_memo text) returns jsonb` — `{"work_id","edition_id","item_id","already"}`
    - `p_edition_id` があればその版を使う（見えなければ `P0002`）。その版がすでに購入予定にあれば新しい行を作らず、今の行の `item_id` と `already: true` を返す（同時の追加に備え、版の行を `for update` でロックしてから確かめる）
    - なければ `register_software` と同じ決まりで版（と、`p_work_id` がなければ作品）を作る。作品の代表画像が空なら `p_image_key` を入れる
    - `memo` は `coalesce(p_memo, '')`
  - `public.delete_wishlist_item(p_item_id uuid) returns text` — `'item'`・`'edition'`・`'work'`（消した中で一番大きいもの）。見えなければ `P0002`。作品→版の順に `for update` でロックしてから消す（`delete_copy` と同じ順）。版に1本もなく、ほかの購入予定もなければ版を消し、作品に版がなければ作品を消す
  - `public.register_purchase(p_wishlist_item_id uuid, <register_software と同じ15個の引数>) returns jsonb` — 先に購入予定を確かめ（見えなければ `P0002`、何も作らない）、`public.register_software(...)` を呼び、続けて `public.delete_wishlist_item(p_wishlist_item_id)` を呼ぶ。`register_software` の戻り値を返す

- [ ] **Step 1: Write the failing test**（`22_wishlist_functions.test.sql`。`21_registration_functions.test.sql` と同じく利用者A・Bを作り、Aとして実行）

```sql
-- add_wishlist_item：新しい作品 → 作品・版（1本なし）・購入予定ができ、already は false、代表画像と版の画像が同じキー
-- add_wishlist_item：既存の版（1本あり）→ 版は増えず購入予定だけ増える
-- add_wishlist_item：同じ版をもう一度 → 行は増えず、同じ item_id と already = true
-- delete_wishlist_item：1本ある版 → 'item'、版も作品も残る
-- delete_wishlist_item：1本もない版で作品にほかの版あり → 'edition'、作品は残る
-- delete_wishlist_item：作品の唯一の版 → 'work'、作品も消える
-- register_purchase：購入予定の版へ（p_edition_id）→ 1本でき、購入予定は消え、版は残る
-- register_purchase：同じ作品の別の版（p_work_id）→ 新しい版に1本、購入予定の版は消え、作品は残る
-- register_purchase：消された購入予定 → throws_ok(..., 'P0002')、作品も版も1本も増えていない
-- Bの購入予定を delete_wishlist_item・register_purchase に → 'P0002'
-- Bの版を add_wishlist_item の p_edition_id に → 'P0002'
-- anon → throws_ok(..., '42501')（3つとも）
```

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase test db`
Expected: FAIL（関数がない）

- [ ] **Step 3: マイグレーションを書き、手元の Supabase に当てる**

Run: `supabase migration up`（`db reset` は使わない。ほかの worktree と共有しているため）

- [ ] **Step 4: Run test to verify it passes**

Run: `supabase test db`
Expected: すべて PASS（`12_all_tables.test.sql` の「anon は public の関数を実行できない」も通る）

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "feat: add database functions to add, remove and purchase wishlist items"
```

### Task 2: コレクションの読み込みに購入予定を足し、購入予定の API を足す

**Files:**
- Modify: `src/collection/types.ts`, `src/collection/api.ts`
- Test: `src/collection/api.test.ts`, `tests/integration/wishlist-api.test.ts`

**Interfaces:**
- Consumes: Task 1 の関数、P4 の `SoftwareRegistration`・`NewEdition`
- Produces:
  - `type WishlistItem = { id: string; editionId: string; memo: string; createdAt: string }`、`Collection.wishlist?: WishlistItem[]`（任意にして既存のテストの見本を変えずに済ませる。`fetchCollection` は必ず埋め、`wishlistEditionIds` も今までどおり埋める）
  - `type WishlistTarget = { kind: "edition"; editionId: string } | { kind: "work"; workId: string; edition: NewEdition } | { kind: "new"; title: string; edition: NewEdition }`
  - `CollectionApi` に足す：
    - `addWishlistItem(input: { target: WishlistTarget; memo: string }): Promise<{ itemId: string; already: boolean }>`
    - `updateWishlistMemo(itemId: string, memo: string): Promise<void>`（0行なら「保存する対象が見つかりません…」、既存の `update` と同じ）
    - `deleteWishlistItem(itemId: string): Promise<"item" | "edition" | "work">`
    - `registerPurchase(wishlistItemId: string, input: SoftwareRegistration): Promise<{ workId: string; editionId: string }>` — `registerSoftware` と同じ引数の組み立てに `p_wishlist_item_id` を足して `register_purchase` を呼ぶ（組み立ては1つの関数にまとめ、`registerSoftware` の振る舞いは変えない）
  - `P0002` は既存の `check` のとおり「対象が見つかりません。ほかの画面で消された可能性があります。」

- [ ] **Step 1: Write the failing tests**

```ts
// src/collection/api.test.ts（偽の client）
test("fetchCollection は購入予定の id・メモ・追加日時を読む", ...); // wishlist: [{ id: "i1", editionId: "e1", memo: "安ければ", createdAt: "…" }]、wishlistEditionIds: ["e1"]
test("addWishlistItem：新しい作品は p_work_id・p_edition_id を null にして add_wishlist_item を呼び、{ itemId, already } を返す", ...);
test("addWishlistItem：既存の版は p_edition_id だけを入れる", ...);
test("registerPurchase は register_software と同じ引数に p_wishlist_item_id を足して register_purchase を呼ぶ", ...);
test("deleteWishlistItem は delete_wishlist_item の戻り値を返す", ...);
```

```ts
// tests/integration/wishlist-api.test.ts（手元の Supabase。registration-api.test.ts と同じ setup）
test("addWishlistItem で入れた版は wishlist に出て、所持品の棚には出ない", async () => {}); // toShelfItems の結果に作品がない
test("registerPurchase で登録すると1本でき、購入予定から外れる", async () => {});
test("deleteWishlistItem で1本もない版を外すと作品も消える", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/collection && bun run test:integration tests/integration/wishlist-api.test.ts`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

`fetchCollection` の購入予定の読み込みを `select("id, edition_id, memo, created_at")` にする。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run test:integration && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src tests/integration
git commit -m "feat: load wishlist items and add, edit, remove and purchase them through the API"
```

### Task 3: 検索と購入予定の一覧を作る純粋な関数

**Files:**
- Create: `src/search/search.ts`, `src/wishlist/entries.ts`
- Test: `src/search/search.test.ts`, `src/wishlist/entries.test.ts`

**Interfaces:**
- Consumes: P2 の `normalizeForSearch`・`consoleTitle`・`workImageKey`・`compareTitles`、P4 の `normalizeJanInput`、Task 2 の `Collection.wishlist`
- Produces:
  - `type SearchQuery = { kind: "jan"; jan: string } | { kind: "title"; text: string }`
  - `parseSearchInput(text: string): SearchQuery | null` — `normalizeJanInput` が値を返せば JAN、空白だけなら `null`、ほかはタイトル（前後の空白を除く）
  - `type WishedEdition = { itemId: string; editionId: string; platformId: string }`
  - `type SearchHit = { kind: "work"; id: string; title: string; imageKey: string | null; status: "owned" | "wished"; platformIds: string[]; count: number; wished: WishedEdition[] } | { kind: "console"; id: string; title: string; imageKey: string | null; status: "owned"; platformIds: string[]; count: number; wished: [] }`
    - `platformIds`・`count` は手元の1本（1台）の機種（機種マスターの並び順、重複なし）と本数。`status` は `count > 0` なら `"owned"`、ほかは `"wished"`
  - `searchCollection(collection: Collection, query: SearchQuery): SearchHit[]` — タイトル：作品（1本以上あるか購入予定がある作品）とゲーム機（1台以上）を `normalizeForSearch` の部分一致で。JAN：その JAN の版（ゲーム機は機種の情報）だけで本数と購入予定を数え、1本もなく購入予定でもない版は出さない。並びは `compareTitles`
  - `type WishlistEntry = { item: WishlistItem; workId: string; title: string; editionName: string | null; platformId: string; imageKey: string | null; ownedCopies: number }`
  - `wishlistEntries(collection: Collection, platformFilter: ReadonlySet<string>): WishlistEntry[]` — 追加日時の新しい順。`imageKey` は版の画像、なければ `workImageKey`。`platformFilter` が空でなければ、その機種のものだけ
  - `wishlistPlatformCounts(collection: Collection): Map<string, number>` — 購入予定にある機種ごとの件数

- [ ] **Step 1: Write the failing tests**

```ts
// src/search/search.test.ts（testHelpers の work・collection に、jan と wishlist を足した見本）
test.each([
  ["４９０２３７０５４８４９５", { kind: "jan", jan: "4902370548495" }],
  [" ゼルダ ", { kind: "title", text: "ゼルダ" }],
  ["   ", null],
])("parseSearchInput(%s)", (t, q) => expect(parseSearchInput(t)).toEqual(q));
test("タイトルはかな・全角半角を無視して部分一致し、本数と機種を出す", ...); // 「ｾﾞﾙﾀﾞ」で「ゼルダの伝説」、count 2
test("購入予定にだけある作品は wished、持っている作品の購入予定の版も wished に入る", ...);
test("JAN は持っている版なら owned と、その版の本数だけを出す", ...); // 作品にほかの機種の1本があっても count はその版だけ
test("JAN が購入予定にだけある版なら wished", ...);
test("JAN が見つからなければ空", ...);
test("ゲーム機をタイトル（機種名＋色）と JAN で探せる", ...);
test("1本もなく購入予定でもない版の JAN は出さない", ...);

// src/wishlist/entries.test.ts
test("追加日時の新しい順に並べ、版の画像がなければ作品の代表画像", ...);
test("機種で絞り込み、その版を持っている本数を ownedCopies に入れる", ...);
test("wishlistPlatformCounts は機種ごとの件数", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/search src/wishlist`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/search src/wishlist && bun run lint && bun run typecheck`
Expected: 成功

- [ ] **Step 5: Commit**

```bash
git add src/search src/wishlist
git commit -m "feat: search the collection and wishlist by title or JAN"
```

### Task 4: 検索画面

**Files:**
- Create: `src/routes/SearchPage.tsx`
- Modify: `src/styles.css`（状態の色）, `src/components/collection/CoverArt.tsx`（`size="mini"`）, `src/App.tsx`（`/search`）
- Test: `src/routes/SearchPage.test.tsx`, `src/components/collection/collection-parts.test.tsx`

**Interfaces:**
- Consumes: Task 3 の `parseSearchInput`・`searchCollection`、P4 の `BarcodeScanner`・`canUseCamera`、`useImageUrls`、`PlatformBadge`
- Produces:
  - `styles.css` の `:root` と `.dark` に `--status-owned`・`--status-owned-soft`・`--status-wish`・`--status-wish-soft`・`--status-none`・`--status-none-soft`（緑・琥珀・灰。文字が地の上で 4.5:1 以上）、`@theme` に `--color-status-*`
  - `<CoverArt size="mini">` — 幅 44px、代わりの表示ではタイトルを出さず略称だけ
  - `/search`：見出し「検索」、欄（`aria-label="タイトルかJAN"`、`enterKeyHint="search"`）、カメラが使えれば「カメラで読む」（押すと欄の下に `BarcodeScanner`、読めたら欄に JAN を入れて閉じる。「閉じる」もある）。欄の値は `?q=`（`replace` で更新）
  - 結果の上に「所持品と購入予定から ◯件」（`aria-live="polite"`）。各行：`CoverArt size="mini"`、札（「持っています」、購入予定の版ごとに「購入予定 <略称>」）、タイトル、機種のバッジと「◯本」（ゲーム機は「◯台」）。`owned` の行は `/works/:id`・`/consoles/:id` へ、`wished` だけの行は `/wishlist` へのリンク
  - 0件（欄に何か入っているとき）：点線の枠に「まだ持っていません」、「JAN <番号> は所持品にも購入予定にもありません」または「「<タイトル>」は所持品にも購入予定にもありません」、「登録する」「購入予定に追加」（URL は「この計画で決めたこと」のとおり）
  - 欄が空のとき：「タイトルかJANを入れると、所持品と購入予定をまとめて探します」
  - 読み込み中は同じ高さの枠、読み込めなければ「読み込めませんでした」と「もう一度読み込む」（一覧と同じ）

- [ ] **Step 1: Write the failing tests**

```tsx
// src/routes/SearchPage.test.tsx（偽の CollectionApi、BarcodeScanner は偽の reader。RegisterPage.test.tsx と同じ組み立て）
test("タイトルを打つと結果を出し、持っているものは「持っています」と機種と本数", async () => {});
test("購入予定の版は「購入予定 PS4」の札を出し、購入予定だけの行は購入予定のタブへ進む", async () => {});
test("JAN を入れると、その版だけを見る", async () => {});
test("見つからないと「まだ持っていません」と、JAN を付けた登録と購入予定への追加を出す", async () => {});
test("?q= で開くとその条件で探し、打つと URL が変わる", async () => {});
test("カメラで読めた JAN で探す", async () => {});

// collection-parts.test.tsx
test("CoverArt の mini は代わりの表示にタイトルを出さない", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/SearchPage.test.tsx src/components`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**（frontend-design の方針と `DESIGN.md` に沿う。見た目は持ち主が選んだ見本のとおり）

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the search screen that checks the collection and wishlist together"
```

### Task 5: 購入予定のタブ

**Files:**
- Create: `src/routes/WishlistPage.tsx`, `src/routes/wishlist/WishlistItemDialog.tsx`
- Modify: `src/App.tsx`（`/wishlist`）
- Test: `src/routes/WishlistPage.test.tsx`

**Interfaces:**
- Consumes: Task 2 の `updateWishlistMemo`・`deleteWishlistItem`、Task 3 の `wishlistEntries`・`wishlistPlatformCounts`、Task 4 の `CoverArt size="mini"`、`useCollectionMutation`、`useImageUrls`
- Produces:
  - `/wishlist`：見出し「購入予定」と「追加」（`/wishlist/new` へのリンク）。機種の絞り込み（`role="group" aria-label="機種"`、各機種は `aria-pressed` のボタンに略称と件数。数字は `tabular-nums` で幅をそろえる）。`?platform=` は機種マスターにある ID だけ受け取る
  - 行：`CoverArt size="mini"`（幅 56px）、タイトル、機種のバッジ、版の名前、メモ、`ownedCopies > 0` なら「もう持っています」の札、「買った」（`/register?wishlist=<id>` へのリンク）、「編集」
  - `<WishlistItemDialog entry onClose>`：メモの欄（`Textarea`）、「保存」、「購入予定から外す」（押すと確認：版に1本もなければ「作品の情報も消えます」、あれば「所持品はそのまま残ります」）。外したら `toast.success("購入予定から外しました")`
  - 0件：「購入予定はまだありません」と「追加」。絞り込みで0件：「条件に合うものはありません」

- [ ] **Step 1: Write the failing tests**

```tsx
test("新しい順に並べ、持っている版に「もう持っています」を出す", async () => {});
test("機種で絞り込むと URL に残り、件数を出す", async () => {});
test("「買った」は /register?wishlist=<id> へ進む", async () => {});
test("メモを直して保存すると updateWishlistMemo を呼ぶ", async () => {});
test("購入予定から外すと確認の後 deleteWishlistItem を呼び、1本もない版では作品の情報も消えると示す", async () => {});
test("購入予定がなければ追加への案内を出す", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/WishlistPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the wishlist tab with platform filters, memos and removal"
```

### Task 6: 購入予定の追加（登録画面の探す・候補を使う）と、検索からの JAN・タイトルの引き継ぎ

**Files:**
- Create: `src/wishlist/save.ts`, `src/routes/register/fields.tsx`, `src/routes/register/WishFormStep.tsx`
- Modify: `src/register/save.ts`（`uploadCover` を export するだけ）, `src/routes/register/FormStep.tsx`（`fields.tsx` を使う）, `src/routes/RegisterPage.tsx`, `src/App.tsx`（`/wishlist/new`）
- Test: `src/wishlist/save.test.ts`, `src/routes/register/WishFormStep.test.tsx`, `src/routes/RegisterPage.test.tsx`

**Interfaces:**
- Consumes: Task 2 の `addWishlistItem`・`WishlistTarget`、P4 の `registrationTargets`・`cleanWorkTitle`・`matchPlatform`・`CoverPicker`・`parseJan`・`uploadCover`
- Produces:
  - `export async function uploadCover(deps, cover): Promise<{ imageKey: string | null; coverFailed: boolean }>`（`register/save.ts`。中身は変えない）
  - `fields.tsx`：`TextField`・`PlatformField`・`Section`（FormStep から移すだけ）、`TargetChoice({ options: { key: string; label: string; disabled?: boolean }[]; value: string | null; onChange; note?: ReactNode })`（FormStep の登録先のラジオの枠を切り出したもの）
  - `type WishDraft = { target: Extract<RegistrationTarget, { kind: "edition" | "work" }> | { kind: "new" }; title: string; edition: EditionInput; source: SourceId | "manual"; sourceRef: string | null; cover: ImageSource | null; memo: string }`
  - `saveWishlistItem(deps: { api: CollectionApi; relay: RelayApi | null; codec?: ImageCodec }, draft: WishDraft): Promise<{ already: boolean; coverFailed: boolean }>` — 既存の版なら画像を保存せず `addWishlistItem({ target: { kind: "edition" } })`。新しい版なら `uploadCover` してから
  - `<WishFormStep candidate={Candidate | null} searched={LookupRequest | null} collection onSaved onBack />` — 「この計画で決めたこと」の欄と文言。登録先は `registrationTargets(collection, { kind: "soft", jan, title })`。購入予定にある版は `disabled`。1本以上ある版を選ぶと「もう持っています（◯本）。それでも購入予定に追加できます。」。保存中は「保存しています…」。成功で `toast.success("購入予定に追加しました")`（`already` なら `toast("もう購入予定に入っています")`、`coverFailed` なら「…パッケージ画像は保存できませんでした」）
  - `RegisterPage({ purpose = "own" }: { purpose?: "own" | "wish" })` — `wish` のとき見出し「購入予定に追加」、入力の段は `WishFormStep`、保存したら `/wishlist` へ。探し方の「手入力」の文言は「手入力で追加する」
  - `?jan=<番号>`（`normalizeJanInput` を通るものだけ）・`?title=<文字>` で開いたら、探し方をそれぞれ「番号」「タイトル」にして、最初に1回だけその条件で探す。中継役がなければ、その JAN・タイトルを `searched` に入れた手入力の段で開く

- [ ] **Step 1: Write the failing tests**

```ts
// src/wishlist/save.test.ts
test("新しい作品はパッケージ画像を保存してから addWishlistItem に imageKey を渡す", ...);
test("既存の版への追加では画像を保存しない", ...);
test("パッケージ画像の保存に失敗しても imageKey null で追加し coverFailed を返す", ...);
```

```tsx
// src/routes/register/WishFormStep.test.tsx
test("候補のタイトルから機種の語を除き、機種を選び、メモを付けて追加する", async () => {});
test("持っている版と同じ JAN だと「もう持っています」と出し、選べば追加できる", async () => {});
test("購入予定にある版は選べない", async () => {});

// src/routes/RegisterPage.test.tsx に追加
test("?jan= で開くと、その JAN で取得元に問い合わせる", async () => {});
test("中継役がなく ?title= で開くと、タイトルを入れた手入力の段になる", async () => {});
test("purpose=wish では購入予定の入力の段になり、保存すると /wishlist へ進む", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/wishlist src/routes/register src/routes/RegisterPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**（FormStep は部品を移すだけで振る舞いを変えない。既存の `FormStep.test.tsx` がそのまま通ること）

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add wishlist items through the register search and carry a searched JAN or title"
```

### Task 7: 「買った」から登録

**Files:**
- Modify: `src/register/save.ts`（`wishlistItemId`）, `src/routes/register/FormStep.tsx`（`purchase`）, `src/routes/RegisterPage.tsx`（`?wishlist=`）
- Test: `src/register/save.test.ts`, `src/routes/register/FormStep.test.tsx`, `src/routes/RegisterPage.test.tsx`

**Interfaces:**
- Consumes: Task 2 の `registerPurchase`、Task 5 の「買った」のリンク
- Produces:
  - `RegistrationDraft` のソフトに任意の `wishlistItemId?: string`。あれば `saveRegistration` は `registerSoftware` の代わりに `api.registerPurchase(wishlistItemId, 同じ入力)` を呼ぶ（写真・パッケージ画像の扱いは同じ）
  - `<FormStep … purchase?: { itemId: string; editionId: string } />` — 種類の切り替えを出さずソフトに固定。登録先は購入予定の版（`kind: "edition"`、初期値）と、その作品の別の版（`kind: "work"`）だけ。別の版を選んだときの機種の初期値は購入予定の版の機種、JAN と版の名前は空
  - `RegisterPage` は `?wishlist=<id>` のとき、コレクションを読んだら入力の段を `purchase` 付きで開く（探す段は出さない）。保存したら `["collection"]` を読み直して `/wishlist` へ進み、`toast.success("登録しました。購入予定から外しました")`。その ID の購入予定がなければ「購入予定が見つかりません。ほかの画面で消された可能性があります。」と「購入予定に戻る」

- [ ] **Step 1: Write the failing tests**

```ts
// src/register/save.test.ts に追加
test("wishlistItemId があれば registerPurchase を呼び、registerSoftware は呼ばない", ...);
```

```tsx
// src/routes/register/FormStep.test.tsx に追加
test("purchase では購入予定の版を選んだ状態で、別の版も選べ、新しい作品は出さない", async () => {});

// src/routes/RegisterPage.test.tsx に追加
test("?wishlist= で開くと入力の段になり、保存すると registerPurchase を呼んで /wishlist へ進む", async () => {});
test("購入予定が消されていたら理由を出す", async () => {});
test("registerPurchase が P0002 で失敗したら、入力を残して理由を出す", async () => {});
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
git commit -m "feat: register a bought wishlist item and remove it from the wishlist"
```

### Task 8: メニュー（上部と、iPhone の幅の下のタブ）

**Files:**
- Modify: `src/routes/AppShell.tsx`
- Test: `src/routes/AppShell.test.tsx`

**Interfaces:**
- Produces:
  - 上部（600px 以上）：`<nav aria-label="メニュー">` に「一覧」「検索」「購入予定」「登録」「設定」。600px 未満では隠す（`max-[600px]:hidden`）
  - 下のタブ（600px 未満だけ）：`<nav aria-label="タブ">` に「検索」（`Search`）「購入予定」（`Bookmark`）「登録」（`ScanBarcode`）「一覧」（`LayoutGrid`）「設定」（`Settings`）。アイコンは `lucide-react`、`aria-hidden`。今の画面は `--selection` の文字。各タブの高さ 56px、下に `env(safe-area-inset-bottom)` の余白。`main` に `max-[600px]:pb-[calc(56px+env(safe-area-inset-bottom))]`
  - 「購入予定」は `/wishlist` と `/wishlist/new` で選択の色、「登録」は `/register`（`?wishlist=` のときも）

- [ ] **Step 1: Write the failing tests**

```tsx
test("上部のメニューに一覧・検索・購入予定・登録・設定が並ぶ", ...);
test("下のタブにも同じ行き先があり、今の画面が分かる", ...); // /wishlist/new で「購入予定」が aria-current="page"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/AppShell.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add search and wishlist to the menu and a bottom tab bar on narrow screens"
```

### Task 9: 仕上げ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「P5（検索と購入予定）の計画で確定したこと」を足す）、`DESIGN.md`（メニュー・下のタブ・状態の3色・検索・購入予定）

- [ ] **Step 1: 手元で目で確かめる**

手元の Supabase（メインのチェックアウトで起動したもの。ポートがぶつかるなら持ち主に知らせる）に確認用のアカウントと見本データを入れ、`bun run --cwd relay dev` と `VITE_RELAY_URL=http://localhost:8787` を付けた `bun run dev` を起動して、ブラウザで次を確かめる：検索でタイトル（かな・半角）と JAN を探す → 色分け → 見つからない JAN から購入予定に追加 → 購入予定のタブで絞り込み・メモ → 「買った」から登録して購入予定から消える → 別の版として登録 → 購入予定から外す。幅375pxで下のタブが中身を隠さないこと、ライトとダーク

- [ ] **Step 2: 全部のテストとチェックを走らせる**

Run: `bun run test --run && bun run test:integration && supabase test db && bun run --cwd relay test --run && bun run lint && bun run typecheck && bun run format:check && bun run build`
Expected: すべて成功

- [ ] **Step 3: 設計書・DESIGN.md を更新してコミット**

```bash
git add docs DESIGN.md
git commit -m "docs: record P5 decisions in the spec and DESIGN.md"
```

- [ ] **Step 4: 手元の Codex でレビューし、指摘を1件ずつ判断する**

Run: `codex review --base main`
直すものは直してテストを走らせ直してからコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く

- [ ] **Step 5: Claude の最終レビュー（superpowers:requesting-code-review）を受けて直す**

- [ ] **Step 6: ブランチをプッシュして CI が通るのを確かめ、プルリクエストを作る（superpowers:finishing-a-development-branch で「プッシュしてプルリクエストを作る」）。本文に「P4 の登録の処理に足したもの」と、共通の部分（メニュー、`CoverArt`、`Collection` の型）を変えた内容を書く。Codex の自動レビューに対応し、main とのコンフリクトを確かめる。マージは持ち主の依頼を待つ**
