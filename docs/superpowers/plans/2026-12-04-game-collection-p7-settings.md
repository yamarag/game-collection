# ゲーム管理アプリ P7（設定）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 設定画面を作り、情報の取得元の優先順（`user_settings.source_priority`）の並べ替えと、機種マスター（`platforms`）の追加・編集・並べ替えを、持ち主が自分でできるようにする。

**Architecture:** 設定の読み書きは `src/settings/` の `SettingsApi`（supabase-js の薄い包み）を通し、`CollectionApi` とは別のプロバイダで渡す（P4 が `CollectionApi` を触っても衝突しにくくするため）。並べ替えは、ドラッグ（dnd-kit）と「上へ」「下へ」のボタンを持つ共通の `SortableList` で行い、動かしたらすぐ保存する（画面は先に並べ替え、失敗したら取り直して戻す）。機種の並び順の保存は、全行の順番を1回で書き換えるデータベースの関数 `reorder_platforms` で行う。

**Tech Stack:** P2 と同じ（Vite＋React＋React Router、Tailwind CSS v4、shadcn/ui、TanStack Query、Vitest＋Testing Library、Supabase＋pgTAP）に、`@dnd-kit/core`・`@dnd-kit/sortable`・`@dnd-kit/utilities` を足す。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「外部情報の取得と中継役」の優先順、「データ」の機種マスター、「画面とデザインの方針」）。全体の順番は `2026-11-30-game-collection-roadmap.md` の P7。

## 着手前に確認したこと（2026-12-04 に確定）

1. **バックアップ失敗の警告は P7 に入れない**（持ち主が選択）。P3 の計画では「画面（P7 の設定画面など）に警告を出す」としたが、中継役を呼ぶ画面側の仕組み（`VITE_RELAY_URL` など）は P4 が足すので、P4 が main に入った後に別のプルリクエストで入れる。イシューに上げる
2. **機種の名前・略称・色はどれも変えられる**（持ち主が選択）。ただし、機種マスターの初期値の名前（`scripts/lib/default-platforms.ts`）を別の名前に書き換えるときは、編集ダイアログに「取得元の機種名との自動の対応づけが効かなくなり、登録のときに手で選ぶことになる」と注意を出す（中継役の `platformName` は初期値の名前を返し、P4 はそれを名前で照合するため）
3. **並べ替えはドラッグと「上へ」「下へ」のボタンの両方**（持ち主が選択）。ドラッグは dnd-kit。キーボードと iPhone ではボタンで確実に動かせる
4. **画面の見本を作り、持ち主の確認を取った**（2026-12-04）。ヘッダーに「一覧」「設定」の切り替え、設定画面に「情報の取得元の順番」と「機種」の2枚のカード、機種の編集・追加ダイアログ

## 設計書にない細部で、この計画で決めたこと

- 機種の削除は作らない（設計書の範囲は「追加・編集」。版やゲーム機の機種の情報が参照しているため）
- 追加した機種は、いちばん下（今の並び順の最大＋1）に入る
- 略称は1〜6文字（見た目の文字数。バッジの幅に収めるため）、名前は1〜40文字。どちらも前後の空白を除いて保存する。同じ名前（前後の空白を除いて完全一致）の機種は追加・変更できない。データベースには長さの制限を足さない（P1 のテーブル定義は変えない）
- 機種の行には、その機種を使っている数（「ソフト 41本・ゲーム機 2台」、なければ「まだ使っていません」）を出す。所持品の読み込み（`useCollection`）から数える
- 並べ替えは動かしたらすぐ保存し、「保存しました」を出す（取得元のカード）。保存は1つずつ順番に送り、最後に動かした順が残るようにする（TanStack Query の mutation の `scope`）
- 取得元のカードに「初期の順（楽天→Yahoo!→IGDB）に戻す」ボタンを置く
- `user_settings` の行がないとき（古いアカウントや、行のないバックアップから戻したとき）は初期の順を表示し、保存で行を作る（`upsert`）
- 保存されている `source_priority` に知らない名前・重複・抜けがあっても、知っているものだけを順に残し、抜けた取得元を初期の順で後ろに足して表示する
- 機種の並び順の保存は、新しいマイグレーションのデータベースの関数 `reorder_platforms(p_ids uuid[])` で1回の処理にする（`security invoker`）。渡した ID が自分の機種の全部とちょうど一致しないとき（ほかの画面で追加した直後など）は何も変えずにエラーにする。表の定義は変えない
- 設定画面の読み書きは `SettingsApi` を別のプロバイダ（`SettingsApiProvider`）で渡す。取得元の優先順を読むフック `useSourcePriority()` は P4 からも使える
- ヘッダーの「一覧」は、`/settings` 以外（一覧・詳細）で選ばれた表示にする

## Global Constraints

- 利用者は自分だけ。すべての表は `owner_id = auth.uid()` の行だけ読み書きでき、新しく作るデータベースの関数も行レベルセキュリティの中で動かす（`security invoker`、`set search_path = ''`）。関数の実行権は `authenticated` だけに付け、`public`・`anon` からは外す
- 取得元は `rakuten`・`yahoo`・`igdb` の3つ。初期の優先順は `rakuten,yahoo,igdb`（`user_settings.source_priority` の既定値）。型は `relay/src/api-types.ts` の `SourceId` を `import type` で使う
- 取得元の画面の名前：楽天ブックス、Yahoo!ショッピング、IGDB
- 機種の色は9色：`red`・`orange`・`yellow`・`green`・`aqua`・`blue`・`violet`・`magenta`・`gray`（データベースの check と同じ）。画面の名前は赤、オレンジ、黄、緑、水色、青、紫、マゼンタ、灰
- 機種の色と略称のバッジは既存の `PlatformBadge` を使う。選択の色は藍（`--selection`）だけ
- 中継役の API の形は変えない。P1 のテーブル定義は変えない（関数を足すマイグレーションだけ）
- 書体は Zen Maru Gothic の400と500だけ。部品は shadcn/ui。ライトとダークの両方の色で読める。操作で配置がずれない
- 画面の文言は日本語。テストは `bun run test`（`bun test` は使わない）
- 公開リポジトリ。接続情報や秘密情報はコミットしない。コミットは公開用アドレスで行う

## Review Focus

1. 「下へ」を素早く何回も押す、ドラッグを続けて行う：保存が届く順がずれても、最後に画面に見えている順が保存されているべき → Task 3・Task 5 にテスト（保存を順番に送ることを確かめる）
2. 保存に失敗する（通信が切れた）：トーストで知らせ、画面の順はサーバーの順に戻るべき（見た目だけ変わったままにならない）→ Task 5・Task 6 にテスト
3. `user_settings` の行がない、または `source_priority` に知らない名前・重複・抜けがある：画面は落ちずに3つを並べ、保存で正しい行ができるべき → Task 2（`normalizeSourcePriority`）と Task 2 の結合テスト
4. 名前の前後に空白を入れる、すでにある名前を入れる：空白は除かれ、重複は保存の前に「同じ名前の機種がすでにあります」と止まるべき（ほかの画面で先に作られた場合も、データベースの一意制約のエラーを同じ文で出す）→ Task 4・Task 2 にテスト
5. 他の画面で機種を追加した後に、古い一覧のまま並べ替える／他人の機種の ID を混ぜる：何も変えずに失敗し、取り直した順に戻るべき → Task 1（pgTAP）と Task 6 にテスト

---

## ファイル構成

```
supabase/
  migrations/20261204000000_reorder_platforms.sql   reorder_platforms(p_ids uuid[])
  tests/21_reorder_platforms.test.sql               pgTAP
src/
  settings/
    sources.ts            SOURCE_IDS、SOURCE_LABELS、normalizeSourcePriority
    reorder.ts            moveItem
    platformForm.ts       PlatformInput、validatePlatformInput、isDefaultPlatformName、platformUsage
    api.ts                SettingsApi、createSettingsApi
    SettingsApiContext.tsx  SettingsApiProvider、useSettingsApi、useSourcePriority、usePlatformMutations
  components/settings/
    SortableList.tsx      ドラッグと上へ・下へのボタンで並べ替える一覧
  routes/
    SettingsPage.tsx      設定画面（2枚のカードを並べる）
    settings/
      SourcePriorityCard.tsx
      PlatformsCard.tsx
      PlatformDialog.tsx  追加と編集のダイアログ
    AppShell.tsx          ヘッダーに「一覧」「設定」
  App.tsx                 /settings のルートと SettingsApiProvider
  test/collectionProviders.tsx  偽の SettingsApi も渡す
tests/integration/
  settings-api.test.ts    手元の Supabase で SettingsApi を確かめる
```

---

### Task 1: 機種の並び順をまとめて書き換える関数

**Files:**
- Create: `supabase/migrations/20261204000000_reorder_platforms.sql`
- Test: `supabase/tests/21_reorder_platforms.test.sql`

**Interfaces:**
- Produces: `public.reorder_platforms(p_ids uuid[]) returns void`。`p_ids` の並びの順に、各機種の `sort_order` を 1, 2, 3… にする。`p_ids` が自分の機種の ID の集合とちょうど一致しない（足りない、余分、重複、他人の ID、null）ときは `raise exception 'platform ids do not match' using errcode = 'P0002'`（画面の `check` が「対象が見つかりません。ほかの画面で…」の文にする）で、何も変えない

- [ ] **Step 1: Write the failing test**

```sql
-- supabase/tests/21_reorder_platforms.test.sql
-- A の機種 p1(1) p2(2) p3(3)、B の機種 q1(1)。authenticated として A で動かす（20_collection_functions と同じ書き方）
select lives_ok($$ select public.reorder_platforms(array[p3, p1, p2]) $$, '全部を渡すと並べ替えられる');
select results_eq($$ select id from public.platforms order by sort_order $$, $$ values (p3), (p1), (p2) $$, '渡した順になる');
select results_eq($$ select sort_order from public.platforms order by sort_order $$, $$ values (1), (2), (3) $$, '1から振り直す');
select throws_ok($$ select public.reorder_platforms(array[p1, p2]) $$, 'P0002', null::text, '足りないと失敗');
select throws_ok($$ select public.reorder_platforms(array[p1, p2, p3, q1]) $$, 'P0002', null::text, '他人の ID を混ぜると失敗');
select throws_ok($$ select public.reorder_platforms(array[p1, p1, p2, p3]) $$, 'P0002', null::text, '重複は失敗');
select throws_ok($$ select public.reorder_platforms(array[p1, null, p2, p3]) $$, 'P0002', null::text, 'null は失敗');
select results_eq(..., '失敗したときは順が変わらない');
-- B として呼ぶと B の機種だけが並ぶ（A の行は変わらない）
-- anon には実行権がない：has_function_privilege('anon', 'public.reorder_platforms(uuid[])', 'execute') が false
```

- [ ] **Step 2: Run test to verify it fails**

Run: `mise exec -- supabase test db`
Expected: FAIL（`reorder_platforms` がない）

- [ ] **Step 3: マイグレーションを書いて当てる**

`security invoker`、`set search_path = ''`、`language plpgsql`。最初に自分の機種の行を `for update` でロックし、`array_length(p_ids)` と `count(distinct id) filter (where id = any(p_ids))` と自分の機種の数がすべて等しく、`array_position(p_ids, null)` が null であることを確かめる。更新は `update public.platforms p set sort_order = o.ord from unnest(p_ids) with ordinality as o(id, ord) where p.id = o.id`。最後に `revoke execute ... from public, anon` と `grant execute ... to authenticated`。

マイグレーションを当てる：`mise exec -- supabase migration up`（`db reset` は使わない。共有の手元の Supabase のデータが消えるため）。

- [ ] **Step 4: Run test to verify it passes**

Run: `mise exec -- supabase test db`
Expected: PASS（既存のテストも含めてすべて）

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261204000000_reorder_platforms.sql supabase/tests/21_reorder_platforms.test.sql
git commit -m "feat(db): add reorder_platforms to rewrite platform order in one call"
```

### Task 2: 設定の読み書き（`SettingsApi`）と、取得元の順・並べ替えの関数

**Files:**
- Create: `src/settings/sources.ts`, `src/settings/reorder.ts`, `src/settings/api.ts`
- Test: `src/settings/sources.test.ts`, `src/settings/reorder.test.ts`, `src/settings/api.test.ts`, `tests/integration/settings-api.test.ts`

**Interfaces:**
- Consumes: Task 1 の `reorder_platforms`、`relay/src/api-types.ts` の `SourceId`、`src/collection/types.ts` の `Platform`・`PlatformColor`
- Produces:
  - `SOURCE_IDS: readonly SourceId[]` = `["rakuten", "yahoo", "igdb"]`（初期の順）
  - `SOURCE_LABELS: Record<SourceId, { name: string; note: string }>`：楽天ブックス「JAN・タイトルで探せます」、Yahoo!ショッピング「JAN・タイトルで探せます」、IGDB「タイトルだけ。英語の題名が中心です」
  - `normalizeSourcePriority(value: unknown): SourceId[]`：配列でなければ `SOURCE_IDS`。知っている名前だけを最初の出現で残し、抜けたものを `SOURCE_IDS` の順で後ろに足す
  - `moveItem<T>(items: readonly T[], from: number, to: number): T[]`：新しい配列を返す。範囲外や `from === to` なら同じ並びの写しを返す
  - `type PlatformInput = { name: string; shortLabel: string; color: PlatformColor }`
  - `interface SettingsApi { fetchSourcePriority(): Promise<SourceId[]>; saveSourcePriority(order: SourceId[]): Promise<void>; addPlatform(input: PlatformInput, sortOrder: number): Promise<string>; updatePlatform(id: string, input: PlatformInput): Promise<void>; reorderPlatforms(ids: string[]): Promise<void> }`
  - `createSettingsApi(client: SupabaseClient): SettingsApi`
  - 失敗は日本語の `Error`：一意制約（`23505`）は「同じ名前の機種がすでにあります」、`P0002` は「対象が見つかりません。ほかの画面で変わった可能性があります。読み込み直してください。」、ほかは「保存できませんでした：…」「読み込めませんでした：…」。`updatePlatform` が0行しか当たらないときも「対象が見つかりません…」

決まり：`fetchSourcePriority` は `user_settings` の `source_priority` を `maybeSingle()` で読み、行がなければ `SOURCE_IDS`、あれば `normalizeSourcePriority`。`saveSourcePriority` は `upsert({ source_priority: order }, { onConflict: "owner_id" })`（`owner_id` は既定の `auth.uid()`）。`addPlatform`・`updatePlatform` は `name`・`shortLabel` の前後の空白を除いて保存する。`addPlatform` は作った行の `id` を返す。

- [ ] **Step 1: Write the failing tests**

```ts
// src/settings/sources.test.ts
test.each([
  [["yahoo", "rakuten", "igdb"], ["yahoo", "rakuten", "igdb"]],
  [["igdb"], ["igdb", "rakuten", "yahoo"]],
  [["yahoo", "amazon", "yahoo"], ["yahoo", "rakuten", "igdb"]],
  [null, ["rakuten", "yahoo", "igdb"]],
  ["rakuten", ["rakuten", "yahoo", "igdb"]],
])("normalizeSourcePriority(%j)", (input, expected) => expect(normalizeSourcePriority(input)).toEqual(expected));

// src/settings/reorder.test.ts
test("moveItem は前から後ろへ・後ろから前へ動かす", () => {
  expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
});
test("moveItem は範囲外なら並びを変えず、元の配列も変えない", ...);

// src/settings/api.test.ts（client.from / rpc を vi.fn で偽装。collection/api.test.ts と同じやり方）
test("一意制約のエラーは「同じ名前の機種がすでにあります」", ...);
test("addPlatform は名前と略称の前後の空白を除いて送る", ...);
test("reorderPlatforms は reorder_platforms に ID の並びを渡す", ...);

// tests/integration/settings-api.test.ts（手元の Supabase。helpers の createUserTracker・signedInClient）
test("user_settings の行がなければ初期の順を返し、保存すると行ができる", ...);
test("行があれば保存で上書きし、読むと保存した順", ...);
test("追加した機種を編集でき、同じ名前は一意制約のエラーの文になる", ...);
test("reorderPlatforms で全機種の順が変わり、足りない ID は失敗して順が変わらない", ...);
test("他のアカウントの user_settings と機種は変わらない", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/settings`
Expected: FAIL（モジュールがない）

- [ ] **Step 3: `sources.ts`・`reorder.ts`・`api.ts` を実装する**

エラーの変換は `src/collection/api.ts` の `check` と同じ考え方で、`23505` の分岐を足した小さな関数を `api.ts` に置く（`collection/api.ts` は変えない）。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/settings && bun run test:integration tests/integration/settings-api.test.ts && bun run typecheck`
Expected: PASS（結合テストは手元の Supabase が起動していること。ポートがぶつかって起動できないときは持ち主に知らせる）

- [ ] **Step 5: Commit**

```bash
git add src/settings tests/integration/settings-api.test.ts
git commit -m "feat: add the settings API for source priority and the platform master"
```

### Task 3: 並べ替えの一覧（ドラッグと上へ・下へ）

**Files:**
- Modify: `package.json`, `bun.lock`（`bun add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`。ロックファイルは手で直さない）
- Create: `src/components/settings/SortableList.tsx`
- Test: `src/components/settings/SortableList.test.tsx`

**Interfaces:**
- Consumes: Task 2 の `moveItem`（呼ぶのは使う側。この部品は `onMove` を呼ぶだけ）
- Produces:
  - `SortableList<T>(props: { items: readonly T[]; getId(item: T): string; getLabel(item: T): string; renderItem(item: T, index: number): ReactNode; renderActions?(item: T): ReactNode; onMove(from: number, to: number): void; label: string })`
  - 各行：左にドラッグの持ち手（`aria-label="<ラベル>をドラッグして並べ替え"`）、`renderItem` の中身、右に「上へ」（`aria-label="<ラベル>を上へ"`、先頭では無効）・「下へ」（末尾では無効）のボタン、`renderActions` の中身
  - 一覧は `<ol aria-label={label}>`
  - ドラッグは `DndContext`＋`SortableContext`（`verticalListSortingStrategy`）、`PointerSensor`（`activationConstraint: { distance: 4 }`）、`TouchSensor`（`delay: 200, tolerance: 6`）、`KeyboardSensor`（`sortableKeyboardCoordinates`）。動かした結果は `onDragEnd` で `onMove(元の位置, 新しい位置)`。移動の縦方向だけに制限する。ドラッグ中の行は藍の枠と影（見本のとおり）。`prefers-reduced-motion` では動きの演出を切る
  - ボタンを押した後も、動いた行の同じボタンにフォーカスを残す（続けて押せるように）

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/settings/SortableList.test.tsx（jsdom ではドラッグを再現しにくいので、ボタンとキーボードで確かめる）
test("「下へ」で onMove(0, 1)、「上へ」で onMove(2, 1)", async () => { ... });
test("先頭の「上へ」と末尾の「下へ」は押せない", ...);
test("行の順に、持ち手・中身・ボタンが並ぶ", ...); // getAllByRole("listitem") の順と名前
test("押した後も、動いた行の同じボタンにフォーカスが残る", async () => {
  // items を親の state で持ち、onMove で moveItem して描き直す。b の「下へ」を押す → フォーカスは b の「下へ」
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test --run src/components/settings`
Expected: FAIL

- [ ] **Step 3: 依存を足して `SortableList` を実装する**

Run: `bun add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test --run src/components/settings && bun run typecheck && bun run lint`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json bun.lock src/components/settings
git commit -m "feat: add a sortable list with drag and up/down buttons"
```

### Task 4: 機種の入力の確かめと、使っている数

**Files:**
- Create: `src/settings/platformForm.ts`
- Test: `src/settings/platformForm.test.ts`

**Interfaces:**
- Consumes: Task 2 の `PlatformInput`、`scripts/lib/default-platforms.ts` の `DEFAULT_PLATFORMS`、`src/collection/types.ts` の `Collection`・`Platform`
- Produces:
  - `NAME_MAX = 40`、`SHORT_LABEL_MAX = 6`
  - `labelLength(value: string): number`：前後の空白を除いた見た目の文字数（`Intl.Segmenter("ja", { granularity: "grapheme" })`）
  - `validatePlatformInput(input: PlatformInput, others: readonly Platform[]): { name?: string; shortLabel?: string }`：エラーの文。名前が空「名前を入れてください」、40文字超「名前は40文字までです」、`others` に前後の空白を除いて同じ名前「同じ名前の機種がすでにあります」。略称が空「略称を入れてください」、6文字超「略称は6文字までです」（編集のときは、`others` に自分を含めない）
  - `isDefaultPlatformName(name: string): boolean`：`DEFAULT_PLATFORMS` の `name` のどれかと完全一致
  - `shouldWarnRename(originalName: string, nextName: string): boolean`：`isDefaultPlatformName(originalName)` で、前後の空白を除いた `nextName` が `originalName` と違うとき `true`
  - `platformUsage(collection: Collection): Map<string, { copies: number; units: number }>`：機種ごとの、手元の1本の数（`works[].editions[]` の `platformId` で `copies.length` を足す）と、手元の1台の数（`consoleModels[]` の `platformId` で `units.length` を足す）
  - `usageText(usage: { copies: number; units: number } | undefined): string`：「ソフト 41本・ゲーム機 2台」「ソフト 6本」「ゲーム機 1台」、どちらも0なら「まだ使っていません」

- [ ] **Step 1: Write the failing test**

```ts
// src/settings/platformForm.test.ts（testHelpers の platforms・work を使う）
test("前後の空白だけ違う同じ名前は重複", () =>
  expect(validatePlatformInput({ name: "  PlayStation 4 ", shortLabel: "PS4", color: "blue" }, platforms).name)
    .toBe("同じ名前の機種がすでにあります"));
test("空の名前・41文字の名前・空の略称・7文字の略称はエラー", ...);
test("略称は見た目の文字数で数える（絵文字や結合文字も1文字）", () => expect(labelLength("ＰＳ５✨")).toBe(4));
test("6文字ちょうどの略称と40文字ちょうどの名前は通る", ...);
test("shouldWarnRename：初期値の名前を変えるときだけ true", () => {
  expect(shouldWarnRename("Nintendo Switch", "Switch")).toBe(true);
  expect(shouldWarnRename("Nintendo Switch", " Nintendo Switch ")).toBe(false);
  expect(shouldWarnRename("自作の機種", "別の名前")).toBe(false);
});
test("platformUsage は機種ごとにソフトの本数とゲーム機の台数を数える", ...);
test("usageText の4通り", ...);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test --run src/settings/platformForm.test.ts`
Expected: FAIL

- [ ] **Step 3: `platformForm.ts` を実装する**

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test --run src/settings/platformForm.test.ts && bun run typecheck`
Expected: PASS（`src` から `scripts/lib/default-platforms.ts` を読み込んで型チェックが通ること）

- [ ] **Step 5: Commit**

```bash
git add src/settings/platformForm.ts src/settings/platformForm.test.ts
git commit -m "feat: validate platform input and count where each platform is used"
```

### Task 5: 設定画面の骨組みと、取得元の順番のカード

**Files:**
- Create: `src/settings/SettingsApiContext.tsx`, `src/routes/SettingsPage.tsx`, `src/routes/settings/SourcePriorityCard.tsx`
- Modify: `src/App.tsx`（`/settings` のルート、`SettingsApiProvider`、`App` に `settingsApi?: SettingsApi`）、`src/routes/AppShell.tsx`（「一覧」「設定」）、`src/test/collectionProviders.tsx`（偽の `SettingsApi` も渡す）
- Test: `src/routes/settings/SourcePriorityCard.test.tsx`, `src/routes/AppShell.test.tsx`, `src/App.test.tsx`（`/settings` が開く）

**Interfaces:**
- Consumes: Task 2 の `SettingsApi`・`SOURCE_LABELS`・`moveItem`、Task 3 の `SortableList`
- Produces:
  - `SettingsApiProvider({ api, children })`、`useSettingsApi(): SettingsApi`
  - `useSourcePriority()`：`useQuery({ queryKey: ["settings", "sourcePriority", userId], queryFn: api.fetchSourcePriority, enabled: Boolean(userId) })`。P4 はこれで優先順を読める
  - `useSaveSourcePriority()`：`useMutation({ scope: { id: "source-priority" } })`。`onMutate` でキャッシュを新しい順に書き換え（先に並べ替える）、`onError` でトースト「保存できませんでした：…」、`onSettled` で取り直す
  - `SettingsPage`：見出し「設定」、`SourcePriorityCard`、`PlatformsCard`（Task 6 まではなし）。幅は詳細画面と同じ（最大980px）
  - `SourcePriorityCard`：見出し「情報の取得元の順番」、説明「登録で候補を探すとき、上から順に試し、見つかったところで止めます。JANで探すときは、JANで探せないIGDBを飛ばします。」、`SortableList`（各行に順位の数字・名前・`note`）、「初期の順（楽天→Yahoo!→IGDB）に戻す」ボタン（すでに初期の順なら押せない）、保存が成功したら「保存しました」（`role="status"`。表示の場所は最初から幅を取っておき、配置をずらさない）
  - `AppShell`：見出し「コレクション」の横に `<nav aria-label="画面">` で「一覧」（`/`）と「設定」（`/settings`、歯車のアイコン）。今の画面に `aria-current="page"` と藍の薄い背景。`/settings` で始まるときは「設定」、それ以外は「一覧」

- [ ] **Step 1: Write the failing tests**

```tsx
// src/routes/settings/SourcePriorityCard.test.tsx（偽の SettingsApi。fetchSourcePriority は保存した順を返す）
test("保存されている順に並ぶ", ...); // ["yahoo","rakuten","igdb"] → listitem の順が Yahoo!ショッピング、楽天ブックス、IGDB
test("「下へ」で並べ替えて保存し、「保存しました」を出す", async () => {
  // 楽天ブックスを下へ → saveSourcePriority(["yahoo","rakuten","igdb"])、status に「保存しました」
});
test("続けて押すと、保存は1つずつ順に送り、最後の順が残る", async () => {
  // saveSourcePriority を手で解決する Promise にし、2回押す → 1回目が解決するまで2回目は呼ばれない
  // 最後に呼ばれた引数が画面の順と同じ
});
test("保存に失敗したらトーストを出し、サーバーの順に戻す", ...);
test("「初期の順に戻す」で ['rakuten','yahoo','igdb'] を保存する。初期の順なら押せない", ...);

// src/routes/AppShell.test.tsx
test.each([["/", "一覧"], ["/works/w1", "一覧"], ["/settings", "設定"]])("%s では %s が選ばれている", ...);

// src/App.test.tsx に追加
test("ログイン中に /settings を開くと設定画面が出る", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes src/App.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

`App` は `settingsApi ?? createSettingsApi(client)` を `useMemo` で作る（`CollectionApi` と同じ）。ログアウトでキャッシュを消す処理（`ClearCacheOnLogout`）は `queryClient.clear()` なので、設定のキャッシュも一緒に消える。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run typecheck && bun run lint`
Expected: PASS（既存のテストも含めて）

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the settings page with source priority ordering"
```

### Task 6: 機種のカードと、追加・編集のダイアログ

**Files:**
- Create: `src/routes/settings/PlatformsCard.tsx`, `src/routes/settings/PlatformDialog.tsx`
- Modify: `src/settings/SettingsApiContext.tsx`（機種の書き込みのフック）、`src/routes/SettingsPage.tsx`
- Test: `src/routes/settings/PlatformsCard.test.tsx`, `src/routes/settings/PlatformDialog.test.tsx`

**Interfaces:**
- Consumes: Task 2 の `SettingsApi`・`moveItem`、Task 3 の `SortableList`、Task 4 の `validatePlatformInput`・`shouldWarnRename`・`platformUsage`・`usageText`・`labelLength`・`SHORT_LABEL_MAX`、`useCollection`、`PlatformBadge`
- Produces:
  - `usePlatformMutations()`：`{ add, update, reorder }`。どれも成功・失敗のあとに `["collection"]` を取り直す（一覧のバッジや絞り込みにすぐ効く）。`reorder` は `scope: { id: "platform-order" }` で1つずつ送り、`onMutate` で `["collection", userId]` の `platforms` を新しい順（`sortOrder` を 1 から振り直す）に書き換え、失敗したらトースト
  - `PlatformsCard`：見出し「機種」、説明「一覧のバッジ、絞り込み、登録の選択肢に、この順で出ます。動かすとすぐに保存します。」、右上に「機種を追加」（主なボタン）。`SortableList` の各行に `PlatformBadge`・名前・`usageText`、`renderActions` に「編集」（`aria-label="<名前>を編集"`。600px 未満は鉛筆のアイコンだけ）
  - `PlatformDialog({ mode: "add" | "edit"; platform?: Platform; platforms: Platform[]; open; onOpenChange; onSubmit(input: PlatformInput): Promise<void> })`：題「機種を追加」／「機種を編集」。名前、略称（説明「一覧のバッジに出ます」、下に「6文字まで」と「n / 6」）、色（9色の `role="radiogroup"`、各色は `role="radio"` と色の名前の `aria-label`。選んだ色の名前を下に出す）、表示の見本（`PlatformBadge` と名前）。`shouldWarnRename` が真なら注意「「<元の名前>」は、取得元が返す機種名と自動で対応づけている名前です。変えると、登録のときにこの機種が自動では選ばれず、手で選ぶことになります。」。追加のときは「追加した機種は、いちばん下に入ります。」。エラーは各欄の下に出し、保存のボタンは送信中は押せない。保存に失敗したら（重複など）ダイアログを閉じずにエラーを出す。追加の初期値は色 `gray`、空の名前と略称
  - 追加の `sortOrder` は、今の機種の `sortOrder` の最大＋1（機種がなければ1）

- [ ] **Step 1: Write the failing tests**

```tsx
// src/routes/settings/PlatformDialog.test.tsx
test("名前を空にすると保存せずにエラーを出す", ...);
test("同じ名前ならエラー「同じ名前の機種がすでにあります」で、onSubmit を呼ばない", ...);
test("初期値の名前を変えると注意が出て、元の名前に戻すと消える", async () => {
  // platform.name = "Nintendo Switch" → 名前を「Switch」に → 注意に「Nintendo Switch」→ 戻すと注意がない
});
test("自分で追加した機種の名前を変えても注意は出ない", ...);
test("略称の文字数を「n / 6」で出し、7文字ならエラー", ...);
test("色を選ぶと見本のバッジの色が変わり、onSubmit に color が入る", ...);
test("onSubmit が失敗したらダイアログを閉じずにエラーを出す", ...);

// src/routes/settings/PlatformsCard.test.tsx（偽の CollectionApi と SettingsApi）
test("機種を並び順に、バッジ・名前・使っている数で並べる", ...);
test("「下へ」で reorderPlatforms に新しい ID の並びを渡す", ...);
test("続けて押すと reorderPlatforms は1つずつ順に呼ばれ、最後の並びが残る", ...);
test("並べ替えの保存に失敗したらトーストを出し、取り直した順に戻す", ...);
test("「機種を追加」で入れた機種は addPlatform(入力, 最大の sortOrder＋1) で保存する", ...);
test("「編集」で開いたダイアログの保存は updatePlatform(id, 入力)", ...);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/settings`
Expected: FAIL

- [ ] **Step 3: 実装する**

ダイアログは既存の `src/routes/detail/*Dialog.tsx` と同じ作り（shadcn/ui の `Dialog`、`useSubmit` があれば使う、画面の高さを超えたらスクロール）。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run typecheck && bun run lint && bun run format:check`
Expected: PASS

- [ ] **Step 5: 画面で確かめる**

`bun run dev` で開き、手元の Supabase のアカウントでログインして（パスワードは持ち主が入れる。入れられないときは `bun run seed:sample` の見本データで、持ち主にログインを頼む）、次を確かめる：ドラッグ（マウス）で取得元と機種を並べ替えられ、再読み込みしても残る／上へ・下へ／機種の追加・編集が一覧のバッジに反映される／初期値の名前を変えたときの注意／ライトとダーク／幅 375px で横にはみ出さない。画面の写真をプルリクエストに載せる。

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "feat: add and edit platforms and reorder them on the settings page"
```

### Task 7: 仕上げ（Codex のレビュー、イシュー、プルリクエスト）

- [ ] **Step 1: すべてのテストとチェック**

Run: `bun run test --run && bun run typecheck && bun run lint && bun run format:check && mise exec -- supabase test db && bun run test:integration && bun run --cwd relay test --run`
Expected: PASS

- [ ] **Step 2: 手元の Codex でレビュー**

Run: `codex review --base main`
指摘は1件ずつ判断する。直すものは直してテストを走らせ直してコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く。

- [ ] **Step 3: Claude の最終レビュー**（superpowers:requesting-code-review）

- [ ] **Step 4: イシューを上げる**

- バックアップ失敗の警告を設定画面に出す（P4 が main に入った後。`GET /backups/status` の `needsAttention` で警告）

- [ ] **Step 5: プッシュしてプルリクエストを作る**

本文には、画面の共通部分の変更（`AppShell` のヘッダーに `<nav>` を足したこと、`App.tsx` に `/settings` と `SettingsApiProvider` を足したこと、`App` の `settingsApi` 引数）、P4 が使える `useSourcePriority()`、追加したマイグレーション、画面の写真を書く。CI と Codex の自動レビューを待って対応し、`gh pr view <番号> --json mergeable` でコンフリクトがないことを確かめる。マージは持ち主の依頼を待つ。
