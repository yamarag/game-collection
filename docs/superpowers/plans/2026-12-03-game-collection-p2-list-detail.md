# ゲーム管理アプリ P2（一覧・詳細）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 手で入れたデータを、棚のような一覧で絞り込み・検索して見られ、詳細画面で直す・消す・足す・版を付け替えることができるようにする。

**Architecture:** 所持品（数百件）を TanStack Query で1回にまとめて読み込み、絞り込み・件数・検索・並び順は `src/collection/` の画面に依存しない関数で計算する。条件は URL のクエリに持つ。書き込みは `CollectionApi`（supabase-js の薄い包み）を通し、複数の行をまとめて変える操作（最後の1本の削除、版の追加、版の付け替え）はデータベースの関数で1回の処理にする。

**Tech Stack:** P0・P1 と同じ（Vite＋React＋React Router、Tailwind CSS v4、shadcn/ui、Vitest＋Testing Library、Supabase＋pgTAP）に、`@tanstack/react-query` を足す。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「機能」の一覧と絞り込み・詳細、「データ」、「画面とデザインの方針」）。全体の順番は `2026-11-30-game-collection-roadmap.md`。

## 着手前に確認したこと（2026-12-03 に確定）

1. 追加は詳細画面からの「もう1本（台）追加」「別の機種の版を追加」まで。まったく新しい作品・ゲーム機の手入力は P4 の登録画面で作る。確かめるために、手元の Supabase へ見本データを入れるスクリプトを作る
2. ある版の最後の1本を消したら、購入予定に入っていない限り版も消し、版がなくなった作品も消す。ゲーム機は、1台もなくなった機種の情報を消す。データベースの関数で1回の処理にする
3. 絞り込み・件数・検索は画面側で計算する。読み込みと更新後の再読込は TanStack Query。条件は URL に持ち、詳細から戻っても残る
4. P2 では画像の場所に機種の色で塗った代わりの表示を出す。画像の差し替えと、状態の写真の表示・追加は P3・P4 の後に入れる
5. 画面の見本（一覧・詳細・編集・削除・付け替え）を作り、持ち主の確認を取った

## 設計書にない細部で、この計画で決めたこと

- ゲーム機は「機種の情報」1つを一覧の1マスにする。マスの名前は「機種名＋色・エディション」（例：Nintendo Switch ホワイト）
- 絞り込みの「形態」では、ゲーム機の1台を「パッケージ」として扱う（手元にある物なので）。「ダウンロード」を選ぶとゲーム機は出ない
- 「付属」の「箱あり」「説明書あり」はゲーム機の箱・説明書にも効く。付属品の有無は詳細だけに出す
- 条件の判定は1本（1台）ごとに行う。作品は、どれか1本がすべてのグループの条件を同時に満たせば出す。タイトル検索は作品のタイトル（ゲーム機はマスの名前）に対して行う
- 各項目の件数は「今の他のグループの条件とタイトル検索のまま、そのグループではその項目だけを選んだときのマスの数」。0件の項目も消さずに薄く出す（配置がずれないように）
- 並び順「タイトル順」は `Intl.Collator("ja", { numeric: true })`。「登録が新しい順」は、マスの中で一番新しい1本（1台）の登録日時の新しい順
- 一覧に出すのは1本（1台）以上あるものだけ。購入予定にだけある版の作品は出さない
- 選択の色は藍（ライト `#2b54d6`、ダーク `#7f9cff`）。機種の9色は見本の値を使う（Task 1）
- ダーク表示の色は `.dark` の下に定義する。OS の設定に合わせて `.dark` を付け外しする処理はイシュー #5 で別に入れる（main に先に入ったら取り込む）
- ログアウトしたら、読み込んだデータを画面のメモリから消す（TanStack Query のキャッシュを空にする）

## Global Constraints

- 利用者は自分だけ。すべての表は `owner_id = auth.uid()` の行だけ読み書きでき、新しく作るデータベースの関数も行レベルセキュリティの中で動かす（`security invoker`）。関数の実行権は `authenticated` だけに付け、`public`・`anon` からは外す
- 状態は5段階（5 新品同様、4 良い、3 普通、2 傷・汚れあり、1 難あり）。数字と言葉を両方表示する
- 形態はパッケージ（`package`）／ダウンロード（`download`）。ダウンロードは状態・パッケージ（箱）・説明書を持たない（データベースの check が拒否する）
- JAN は8桁か13桁の数字（先頭の0を残す）。空なら持たない
- 同じグループ内は「どれかに当てはまる」、グループ同士とタイトル検索は「すべてに当てはまる」
- タイトル検索は部分一致。ひらがな／カタカナ、全角／半角の違いを無視する
- 一覧の並び順はタイトル順が初期値。登録が新しい順にも切り替えられる
- 今の条件は一覧の上に並べ、×で個別に、「すべて外す」でまとめて解除する。左メニューに解除ボタンは置かない
- 条件を選んでも、件数の桁が変わっても、配置がずれない（件数は等幅の数字で幅を固定）
- 書体は Zen Maru Gothic の400と500だけ。部品は shadcn/ui。ライトとダークの両方の色を用意する
- 画面の文言は日本語。テストは `bun run test`（`bun test` は使わない）

## Review Focus

1. 半角カナや全角英数で検索する：`ﾄﾞﾗｺﾞﾝ` で「ドラゴン」、`ＦＦ` で「ff」、ひらがなの `どらごん` でカタカナの題名が見つかるべき → Task 3 にテストを追加
2. 購入予定に入っている版の最後の1本を消す：版と作品は残り（一覧からは消える）、購入予定も残るべき → Task 2 にテストを追加
3. パッケージの1本をダウンロードに直す：状態・箱・説明書が消えて保存できるべき（データベースの check で失敗しない）→ Task 4 にテストを追加
4. 古いURLや手で書き換えたURL（消した機種のID、`cond=9`、知らない `sort`）で一覧を開く：落ちずに、その値だけ無視するべき → Task 3 にテストを追加
5. 自動ログアウトの後：前の画面のデータがキャッシュに残らないべき → Task 4 にテストを追加

---

## ファイル構成

```
src/
  styles.css                         色の変数（選択色、機種9色、ライト／ダーク）
  lib/condition.ts                   状態の言葉
  lib/queryClient.ts                 QueryClient の作成
  components/ui/                     shadcn/ui の部品（checkbox, dialog, alert-dialog, select, textarea, toggle-group, sonner を足す）
  components/collection/
    PlatformBadge.tsx                機種バッジ
    ConditionMeter.tsx               状態メーター
    CoverArt.tsx                     パッケージ画像の代わりの表示
  collection/
    types.ts                         読み込んだデータの型
    api.ts                           CollectionApi（読み込みと書き込み）
    CollectionApiContext.tsx         CollectionApi の配布、useCollection、各書き込みのフック
    search.ts                        検索用の正規化
    shelf.ts                         一覧のマス（ShelfItem）への変換と並び順
    filters.ts                       条件の判定と項目ごとの件数
    listParams.ts                    条件と URL クエリの相互変換
    deleteImpact.ts                  削除で何まで消えるかの判定（確認文用）
  routes/
    AppShell.tsx                     見出し「コレクション」と中身の枠
    ListPage.tsx                     一覧（/）
    list/FilterSidebar.tsx, list/ActiveFilters.tsx, list/ListToolbar.tsx, list/Shelf.tsx
    WorkPage.tsx                     作品の詳細（/works/:workId）
    ConsolePage.tsx                  ゲーム機の詳細（/consoles/:modelId）
    detail/CopyDialog.tsx, detail/UnitDialog.tsx, detail/EditionDialog.tsx,
    detail/MoveEditionDialog.tsx, detail/TitleDialog.tsx, detail/ConsoleModelDialog.tsx, detail/DeleteDialog.tsx
  routes/HomePage.tsx                削除（ListPage に置き換え）
supabase/
  migrations/20261203000000_collection_functions.sql
  tests/20_collection_functions.test.sql
  tests/12_all_tables.test.sql       関数の実行権の守りを追加
scripts/seed-sample.ts               見本データ（手元の Supabase 専用）
tests/integration/collection-api.test.ts, tests/integration/seed-sample.test.ts
tests/scripts/seed-sample.test.ts
```

---

### Task 1: テーマと共通の部品

**Files:**
- Modify: `src/styles.css`, `package.json`, `bun.lock`（`bun add` で更新）
- Create: `src/lib/condition.ts`, `src/components/collection/PlatformBadge.tsx`, `ConditionMeter.tsx`, `CoverArt.tsx`, `src/components/ui/*`（`bunx shadcn@latest add checkbox dialog alert-dialog select textarea toggle-group sonner`）
- Test: `src/components/collection/collection-parts.test.tsx`

**Interfaces:**
- Consumes: `PlatformColor`（`scripts/lib/default-platforms.ts` と同じ9色。画面側では `src/collection/types.ts` に同じ型を置く。Task 1 で `types.ts` の `Platform` と `PlatformColor` だけ先に作る）
- Produces:
  - `CONDITION_LABELS: Record<1|2|3|4|5, string>`（`src/lib/condition.ts`）
  - `type Platform = { id: string; name: string; shortLabel: string; color: PlatformColor; sortOrder: number }`
  - `<PlatformBadge platform={Platform} />` — 文字は `shortLabel`、`title` に `name`、背景は `var(--pf-<color>)`
  - `<ConditionMeter condition={1..5} />` — 点5つ（`aria-hidden`）と文字「4 良い」
  - `<CoverArt title={string} platform={Platform} size?: "shelf" | "detail" />` — 機種の色で塗ったケース。左上に略称、下にタイトル。縦横比 5:7
  - CSS 変数：`--selection`、`--selection-soft`、`--pf-red` … `--pf-gray`（`:root` と `.dark` の両方）

- [ ] **Step 1: Write the failing test**

```tsx
test("状態メーターは数字と言葉を出し、点は読み上げない", () => {
  render(<ConditionMeter condition={4} />);
  expect(screen.getByText("4 良い")).toBeInTheDocument();
  expect(document.querySelectorAll("[aria-hidden='true'] > *")).toHaveLength(5);
});
test("機種バッジは略称を出し、正式名を title に持つ", () => {
  render(<PlatformBadge platform={{ id: "p", name: "Nintendo Switch", shortLabel: "SW", color: "red", sortOrder: 2 }} />);
  expect(screen.getByText("SW")).toHaveAttribute("title", "Nintendo Switch");
});
test("代わりの表示はタイトルと略称を出す", () => {
  render(<CoverArt title="海底都市アトラ" platform={ps5} />);
  expect(screen.getByText("海底都市アトラ")).toBeInTheDocument();
  expect(screen.getByText("PS5")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test --run src/components/collection`
Expected: FAIL（部品がない）

- [ ] **Step 3: `bun add @tanstack/react-query`、shadcn の部品を追加し、色の変数と3つの部品を実装する**

色は見本の値を使う。機種9色（ライト／ダーク）：red `#e0464c`/`#ec5d62`、orange `#ef6a1a`/`#f7843b`、yellow `#d99a12`/`#e8b23a`、green `#2f9a62`/`#3fb878`、aqua `#139aa6`/`#2bb6c2`、blue `#3b5fd9`/`#5f7ff0`、violet `#8549c0`/`#a06ad8`、magenta `#cc3d94`/`#e05cad`、gray `#6c6f7a`/`#8a8e99`。shadcn の `--primary` と `--ring` を選択色に合わせる。

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src package.json bun.lock components.json
git commit -m "feat: add theme colors, platform badge, condition meter, and cover placeholder"
```

### Task 2: まとめて変えるデータベースの関数

**Files:**
- Create: `supabase/migrations/20261203000000_collection_functions.sql`, `supabase/tests/20_collection_functions.test.sql`
- Modify: `supabase/tests/12_all_tables.test.sql`

**Interfaces:**
- Produces（どれも `language plpgsql security invoker set search_path = ''`。`public`・`anon` から実行権を外し、`authenticated` に付ける）:
  - `public.delete_copy(p_copy_id uuid) returns text` — 消した中で一番大きいものを返す：`'copy'`、`'edition'`、`'work'`。版に1本もなくなり、その版が購入予定（`wishlist_items`）に入っていなければ版を消し、作品に版がなくなれば作品も消す。見つからない（他人の行を含む）ときは `errcode = 'P0002'`
  - `public.delete_console_unit(p_unit_id uuid) returns text` — `'unit'` か `'model'`。見つからないときは `P0002`
  - `public.add_edition(p_work_id uuid, p_platform_id uuid, p_edition_name text, p_jan text, p_format text, p_condition smallint, p_has_box boolean, p_has_manual boolean, p_memo text) returns uuid` — 版と1本目を一緒に作り、版のIDを返す。1本目が check で拒否されたら版も残らない
  - `public.move_edition(p_edition_id uuid, p_target_work_id uuid) returns uuid` — 版を別の作品へ移し、移し先の作品のIDを返す。`p_target_work_id` が null なら、元の作品と同じタイトルの作品を新しく作って移す。移し先が今の作品なら `errcode = '22023'`。元の作品に版がなくなれば元の作品を消す。他人の作品へは既存の所有者トリガーが `23503` で拒否する

- [ ] **Step 1: Write the failing test**（`20_collection_functions.test.sql`。利用者A・Bを作り、Aとして `set local role authenticated` と `request.jwt.claims` で実行）

```sql
-- 1本目を消す（版に2本）→ 'copy'、版は残る
select is(public.delete_copy('a…copy1'), 'copy', '2本ある版の1本を消すと1本だけ消える');
-- 版の最後の1本（作品に他の版あり）→ 'edition'
-- 作品の最後の1本 → 'work'、作品の行がなくなる
-- 購入予定に入っている版の最後の1本 → 'copy'、版・作品・購入予定は残る
-- Bの1本 → throws_ok(..., 'P0002')、Bの行は残る（postgres に戻して確かめる）
-- anon → throws_ok(..., '42501')
-- delete_console_unit：最後の1台 → 'model'
-- add_edition：パッケージで状態なし → throws_ok(..., '23514')、版は増えていない
-- move_edition：既存の作品へ → 移し先のID、元の作品は消える／null → 同じタイトルの新しい作品／今の作品へ → '22023'／Bの作品へ → '23503'
```

`12_all_tables.test.sql` に「anon は public の関数を実行できない」を足す（`pg_proc` の public スキーマの全関数で `has_function_privilege('anon', oid, 'EXECUTE')` が空）。

- [ ] **Step 2: Run test to verify it fails**

Run: `supabase test db`
Expected: FAIL（関数がない）

- [ ] **Step 3: マイグレーションを上の Interfaces どおりに書き、手元の Supabase に当てる**

Run: `supabase migration up`（`db reset` は手元のアカウントが消えるので使わない。消えたら `bun run user:create` で作り直す）

- [ ] **Step 4: Run test to verify it passes**

Run: `supabase test db`
Expected: すべて PASS

- [ ] **Step 5: Commit**

```bash
git add supabase
git commit -m "feat: add database functions for deleting copies and moving editions"
```

### Task 3: 一覧の計算（検索・条件・件数・並び順・URL）

**Files:**
- Create: `src/collection/types.ts`（Task 1 の続き）, `search.ts`, `shelf.ts`, `filters.ts`, `listParams.ts`
- Test: `src/collection/search.test.ts`, `shelf.test.ts`, `filters.test.ts`, `listParams.test.ts`

**Interfaces:**
- Produces:
  - 型（`types.ts`）：
    - `Copy = { id; editionId; format: "package" | "download"; condition: Condition | null; hasBox: boolean | null; hasManual: boolean | null; memo: string; createdAt: string }`
    - `Edition = { id; workId; platformId; editionName: string | null; jan: string | null; copies: Copy[] }`
    - `Work = { id; title; createdAt: string; editions: Edition[] }`
    - `ConsoleUnit = { id; consoleModelId; condition: Condition; hasBox: boolean; hasManual: boolean; hasAccessories: boolean; memo: string; createdAt: string }`
    - `ConsoleModel = { id; platformId; modelNumber: string | null; colorEdition: string | null; jan: string | null; units: ConsoleUnit[] }`
    - `Collection = { platforms: Platform[]; works: Work[]; consoleModels: ConsoleModel[]; wishlistEditionIds: string[] }`
    - `Condition = 1 | 2 | 3 | 4 | 5`
  - `normalizeForSearch(text: string): string` — NFKC → 小文字 → カタカナ（U+30A1〜U+30F6）をひらがなへ → 空白を除く
  - `type ShelfItem = { kind: "soft" | "console"; id: string; title: string; platformIds: string[]; count: number; latestAt: string; units: FilterUnit[] }`、`type FilterUnit = { platformId: string; format: "package" | "download"; condition: Condition | null; hasBox: boolean | null; hasManual: boolean | null }`
  - `toShelfItems(collection: Collection): ShelfItem[]` — 1本（1台）もないものは除く。`platformIds` は機種の `sortOrder` 順で重複なし。ゲーム機の `format` は `"package"`
  - `consoleTitle(model: ConsoleModel, platform: Platform): string`
  - `sortShelfItems(items: ShelfItem[], sort: ListSort): ShelfItem[]`、`type ListSort = "title" | "newest"`
  - `type Filters = { kind: Set<"soft" | "console">; platform: Set<string>; condition: Set<Condition>; format: Set<"package" | "download">; extras: Set<"box" | "manual">; q: string }`、`emptyFilters(): Filters`
  - `matchesFilters(item: ShelfItem, filters: Filters): boolean`
  - `facetCounts(items: ShelfItem[], filters: Filters): { kind: Map<…, number>; platform: Map<string, number>; condition: Map<Condition, number>; format: Map<…, number>; extras: Map<…, number> }`
  - `parseListParams(params: URLSearchParams, platformIds: ReadonlySet<string>): { filters: Filters; sort: ListSort }`、`toListParams(filters: Filters, sort: ListSort): URLSearchParams` — キーは `kind`、`platform`、`cond`、`format`、`extras`（値はカンマ区切り）、`q`、`sort`（`newest` のときだけ）。空の条件は書かない

- [ ] **Step 1: Write the failing tests**

```ts
test.each([
  ["ﾄﾞﾗｺﾞﾝ", "ドラゴン"], ["ＦＦ", "ff"], ["どらごん", "ドラゴン"], ["ドラゴン クエスト", "ドラゴンクエスト"],
])("%s で %s が見つかる", (q, title) => {
  expect(normalizeForSearch(title)).toContain(normalizeForSearch(q));
});

test("同じ作品の別機種の版は1マスにまとまり、本数は全部の合計", () => {
  const [item] = toShelfItems(collectionWith({ work: "星降る丘", editions: [{ pf: "sw", copies: 1 }, { pf: "steam", copies: 2 }] }));
  expect(item.platformIds).toEqual(["sw", "steam"]);
  expect(item.count).toBe(3);
});
test("1本もない作品（購入予定だけ）は出さない", () => { /* editions: [{ copies: 0 }] → [] */ });

test("同じグループはどれか、グループ同士はすべて", () => {
  // 状態5のSW版と、状態2のPS4版を持つ作品：{platform: sw, condition: 2} では出ない（同じ1本が両方を満たさない）
  // {platform: sw, condition: 5 or 2} では出る
});
test("状態を選ぶとダウンロード版だけの作品は出ない", () => {});
test("形態パッケージでゲーム機が出て、ダウンロードでは出ない", () => {});
test("件数は他のグループの条件のまま、その項目だけ選んだときの数", () => {
  // 機種でSWを選んでいるとき、機種PS4の件数は PS4 だけを選んだときの数（SW の選択に左右されない）、状態5の件数は SW かつ状態5の数
});
test("タイトル順は ja の並び、登録が新しい順は一番新しい1本の順", () => {});

test("壊れた値は無視する", () => {
  const { filters, sort } = parseListParams(new URLSearchParams("platform=gone,sw&cond=9,4&sort=xyz&kind=car"), new Set(["sw"]));
  expect([...filters.platform]).toEqual(["sw"]);
  expect([...filters.condition]).toEqual([4]);
  expect(filters.kind.size).toBe(0);
  expect(sort).toBe("title");
});
test("toListParams と parseListParams は往復で同じになる", () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/collection`
Expected: FAIL（関数がない）

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run src/collection && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src/collection
git commit -m "feat: compute shelf items, filters, facet counts, and search for the list"
```

### Task 4: データの読み書きと画面の土台

**Files:**
- Create: `src/collection/api.ts`, `src/collection/CollectionApiContext.tsx`, `src/collection/deleteImpact.ts`, `src/lib/queryClient.ts`, `src/routes/AppShell.tsx`
- Modify: `src/App.tsx`（QueryClientProvider、CollectionApiProvider、ログアウトでキャッシュを空にする）
- Test: `src/collection/api.test.ts`, `src/collection/deleteImpact.test.ts`, `src/App.test.tsx`, `tests/integration/collection-api.test.ts`

**Interfaces:**
- Consumes: Task 2 の関数、Task 3 の型
- Produces:
  - `type CopyInput = { format: "download"; memo: string } | { format: "package"; condition: Condition; hasBox: boolean; hasManual: boolean; memo: string }`
  - `type EditionInput = { platformId: string; editionName: string | null; jan: string | null }`
  - `type UnitInput = { condition: Condition; hasBox: boolean; hasManual: boolean; hasAccessories: boolean; memo: string }`
  - `type ConsoleModelInput = { platformId: string; modelNumber: string | null; colorEdition: string | null; jan: string | null }`
  - `interface CollectionApi { fetchCollection(): Promise<Collection>; updateWorkTitle(workId: string, title: string): Promise<void>; updateEdition(editionId: string, input: EditionInput): Promise<void>; addCopy(editionId: string, input: CopyInput): Promise<void>; updateCopy(copyId: string, input: CopyInput): Promise<void>; deleteCopy(copyId: string): Promise<"copy" | "edition" | "work">; addEdition(workId: string, edition: EditionInput, copy: CopyInput): Promise<string>; moveEdition(editionId: string, targetWorkId: string | null): Promise<string>; updateConsoleModel(modelId: string, input: ConsoleModelInput): Promise<void>; addConsoleUnit(modelId: string, input: UnitInput): Promise<void>; updateConsoleUnit(unitId: string, input: UnitInput): Promise<void>; deleteConsoleUnit(unitId: string): Promise<"unit" | "model"> }`
  - `createCollectionApi(client: SupabaseClient): CollectionApi` — 失敗は日本語の `Error` にして投げる。`toCopyRow(input: CopyInput)` はダウンロードなら `condition`・`has_box`・`has_manual` を `null` にする
  - `<CollectionApiProvider api={CollectionApi}>`、`useCollectionApi(): CollectionApi`、`useCollection(): UseQueryResult<Collection>`（キーは `["collection", userId]`）、`useCollectionMutation<A, R>(fn: (api: CollectionApi, args: A) => Promise<R>)` — 成功したら `["collection"]` を読み直す
  - `deleteImpact(collection: Collection, copyId: string): "copy" | "edition" | "work"`（Task 2 の `delete_copy` と同じ判定。確認文に使う）
  - `<AppShell>` — 見出し `h1`「コレクション」と中身
  - `createQueryClient(): QueryClient`（`retry: 1`、`refetchOnWindowFocus: false`）

- [ ] **Step 1: Write the failing tests**

```ts
test("パッケージからダウンロードに直すと、状態・箱・説明書を null で送る", async () => {
  const { client, update } = fakeTableClient();
  await createCollectionApi(client).updateCopy("c1", { format: "download", memo: "" });
  expect(update).toHaveBeenCalledWith({ format: "download", condition: null, has_box: null, has_manual: null, memo: "" });
});
test("deleteImpact：購入予定に入っている版の最後の1本は copy", () => {});
test("deleteImpact：作品の最後の1本は work", () => {});
```

```tsx
// src/App.test.tsx に追加
test("ログアウトすると読み込んだデータのキャッシュを消す", async () => {
  // fakeSession でログイン → useCollection が読み込む → emit("SIGNED_OUT", null) → queryClient.getQueryData(["collection", "user-1"]) が undefined
});
```

```ts
// tests/integration/collection-api.test.ts（手元の Supabase）
test("fetchCollection は作品・版・1本・ゲーム機・購入予定の版IDを読める", async () => {});
test("deleteCopy・moveEdition・addEdition が関数を呼び、結果を返す", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src && bun run test:integration`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装し、`App.tsx` で `QueryClientProvider`・`CollectionApiProvider` を組み込む。session が null になったら `queryClient.clear()` する**

`fetchCollection` は4つの読み込みを並べて行う：`platforms`（`sort_order` 順）、`works` に `editions(…, copies(…))` を入れ子で、`console_models` に `console_units(…)` を入れ子で、`wishlist_items` の `edition_id`。列名を camelCase に直す。

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run test:integration && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src tests/integration
git commit -m "feat: load and update the collection through a typed API with TanStack Query"
```

### Task 5: 見本データのスクリプト

**Files:**
- Create: `scripts/seed-sample.ts`
- Modify: `package.json`（`"seed:sample": "bun scripts/seed-sample.ts"`）、`README.md`（手元で確かめる手順に1行）
- Test: `tests/scripts/seed-sample.test.ts`, `tests/integration/seed-sample.test.ts`

**Interfaces:**
- Consumes: `readEnvConfig()`（`scripts/lib/prompt.ts`）
- Produces:
  - `assertLocalSupabase(url: string): void` — ホスト名が `localhost`・`127.0.0.1`・`[::1]` 以外なら `Error("見本データは手元の Supabase にだけ入れられます")`
  - `seedSample(opts: { url: string; secretKey: string; email: string }): Promise<{ works: number; consoleModels: number }>` — メールアドレスの利用者を探し、すでに作品があれば `Error("すでにデータがあるので入れません")`。見本の画面と同じ程度の量（作品12、うち複数機種の作品4、複数本の版2、ダウンロードだけの作品2、ゲーム機3、購入予定1）を、`owner_id` を指定して入れる。題名は架空のもの
  - `bun run seed:sample <email>`

- [ ] **Step 1: Write the failing tests**

```ts
test.each(["https://abc.supabase.co", "http://example.com:54321"])("%s には入れない", (url) => {
  expect(() => assertLocalSupabase(url)).toThrow("手元の Supabase");
});
test("localhost には入れられる", () => expect(() => assertLocalSupabase("http://127.0.0.1:54321")).not.toThrow());
```

```ts
// tests/integration/seed-sample.test.ts
test("見本データを入れ、2回目は断る", async () => {
  // createUser → seedSample → works が12、console_models が3 → もう一度 seedSample は「すでにデータがある」で失敗
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run tests/scripts/seed-sample.test.ts && bun run test:integration`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run test:integration`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add scripts package.json README.md tests
git commit -m "feat: add a script that seeds sample data into the local Supabase"
```

### Task 6: 一覧画面

**Files:**
- Create: `src/routes/ListPage.tsx`, `src/routes/list/FilterSidebar.tsx`, `ActiveFilters.tsx`, `ListToolbar.tsx`, `Shelf.tsx`
- Modify: `src/App.tsx`（`/` を ListPage に）
- Delete: `src/routes/HomePage.tsx`
- Test: `src/routes/ListPage.test.tsx`

**Interfaces:**
- Consumes: Task 3 の関数、Task 4 の `useCollection`、Task 1 の部品
- Produces:
  - `/`。左メニュー（`aside`、名前「絞り込み」）に5グループ（種類・機種・状態・形態・付属）。各項目は shadcn の `Checkbox`＋名前＋件数。機種はバッジと正式名、状態は状態メーター
  - 上の帯：検索欄（名前「タイトルで探す」）、並び順の切り替え（「タイトル順」「登録が新しい順」）、件数「12作品」
  - 条件の列：選んだ項目ごとに「グループ名：項目名」と×（名前「〇〇を外す」）、2つ以上あれば「すべて外す」。何も選んでいないときは案内文。列の高さは固定
  - 棚：`CoverArt`、持っている機種のバッジ、本数（ソフトは「本」、ゲーム機は「台」）、タイトル。ソフトは `/works/:id`、ゲーム機は `/consoles/:id` へのリンクで、`state.listSearch` に今のクエリ文字列を渡す
  - 読み込み中は同じ大きさの棚の枠、失敗したら「読み込めませんでした」と「もう一度読み込む」。条件に合うものがなければ「条件に合うものはありません」
  - 条件と並び順は `useSearchParams` と Task 3 の `parseListParams`／`toListParams` で URL に持つ（`replace: true`）

- [ ] **Step 1: Write the failing tests**（`QueryClient` に `setQueryData(["collection", "user-1"], sample)` して描く）

```tsx
test("機種を選ぶと、その機種を持つ作品だけが残り、上に条件が並ぶ", async () => {});
test("×で条件を1つ外し、すべて外すでまとめて外す", async () => {});
test("各項目の横に件数を出し、0件の項目も残す", async () => {});
test("ひらがなで検索するとカタカナの題名が残る", async () => {});
test("URL の条件で開くと、その条件が選ばれた状態になる", async () => {});
test("並び順を切り替えると順番が変わり、URL に sort=newest が入る", async () => {});
test("作品を開くと、今の条件をリンクの state に渡す", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/ListPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 見本の一覧画面に合わせて実装する（左メニュー幅288px、600px未満は左メニューを上に置く）**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the shelf list with multi-select filters, counts, search, and sort"
```

### Task 7: 作品の詳細（見る・1本の追加・編集・削除）

**Files:**
- Create: `src/routes/WorkPage.tsx`, `src/routes/detail/CopyDialog.tsx`, `src/routes/detail/DeleteDialog.tsx`, `src/routes/detail/TitleDialog.tsx`
- Modify: `src/App.tsx`（`/works/:workId`）
- Test: `src/routes/WorkPage.test.tsx`

**Interfaces:**
- Consumes: Task 4 の `useCollection`・`useCollectionMutation`・`deleteImpact`
- Produces:
  - `/works/:workId`。上に `CoverArt`（大）、タイトル、機種のバッジ、合計の本数、「タイトルを直す」「別の機種の版を追加」。その下に版ごとの段（機種バッジ、機種名と版の名前、JAN、「もう1本追加」「版を直す」「別の作品へ移す」）と、1本ごとの行（形態、状態メーター、箱・説明書、メモ、「編集」「削除」）
  - 「一覧へ戻る」は `/` に `state.listSearch` を付けて戻る（なければ条件なし）
  - `<CopyDialog mode="add" | "edit" initial?: Copy onSave={(input: CopyInput) => Promise<void>} />` — 形態の切り替え、状態（5〜1のボタン）、箱あり・説明書あり、メモ。ダウンロードでは状態と付属を押せない。パッケージで状態が未選択なら「保存」を押せない
  - `<DeleteDialog open title={string} message={string} onConfirm={() => Promise<void>} onOpenChange />`（shadcn の `AlertDialog`）。作品の詳細では `deleteImpact` の結果から文言を作る。文言は見本どおり（work：「最後の1本なので、作品「…」も一覧から消えます。」、edition：「この版の最後の1本なので、版（…）も消えます。」、copy：「この1本の記録を消します。」、どれも「元には戻せません。」）。削除中はボタンを押せない。`work` が消えたら一覧へ戻る
  - 保存・削除の後は sonner で「保存しました」「追加しました」「削除しました」。失敗したらダイアログを閉じずにエラー文を出す
  - タイトルは前後の空白を除き、空なら保存できない
  - 存在しない作品IDなら「見つかりませんでした」と「一覧へ戻る」

- [ ] **Step 1: Write the failing tests**（偽の `CollectionApi` を `CollectionApiProvider` に渡す）

```tsx
test("版ごとに1本ずつ、状態メーターと箱・説明書を出す", async () => {});
test("ダウンロードに切り替えると状態と付属を押せず、そのまま保存できる", async () => {
  // updateCopy が { format: "download", memo: "…" } で呼ばれる
});
test("パッケージで状態を選ぶまで保存を押せない", async () => {});
test("作品の最後の1本を消すと確認文に作品も消えると出し、消したら一覧へ戻る", async () => {});
test("削除中は削除ボタンを押せない", async () => {});
test("タイトルを空白だけにすると保存できない", async () => {});
test("一覧へ戻るで、来たときの条件のURLに戻る", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/WorkPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 見本の詳細画面に合わせて実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the work detail with adding, editing, and deleting copies"
```

### Task 8: 版の編集・追加・付け替え

**Files:**
- Create: `src/routes/detail/EditionDialog.tsx`, `src/routes/detail/MoveEditionDialog.tsx`
- Modify: `src/routes/WorkPage.tsx`
- Test: `src/routes/detail/EditionDialog.test.tsx`, `src/routes/detail/MoveEditionDialog.test.tsx`

**Interfaces:**
- Consumes: Task 3 の `normalizeForSearch`、Task 4 の API
- Produces:
  - `<EditionDialog mode="edit" initial={Edition} … />` — 機種（`Select`、機種マスターの `sortOrder` 順）、版の名前、JAN。`mode="add"` では続けて1本目（`CopyDialog` と同じ入力欄）も入れ、`addEdition` を呼ぶ
  - `parseJan(text: string): { ok: true; jan: string | null } | { ok: false; message: string }`（`EditionDialog.tsx` から export。前後の空白を除き、空なら null、8桁か13桁の数字でなければ「JANは8桁か13桁の数字で入れてください」）
  - `<MoveEditionDialog … />` — 移し先を今の作品以外のソフトからタイトルで探す（`normalizeForSearch` で部分一致、最大8件）か、「新しい作品として独立させる」。元の作品に版が残らないときは「移すと、この作品は消えます。」と出す。移したら移し先の作品の詳細へ進む

- [ ] **Step 1: Write the failing tests**

```ts
test.each([["0123456789012", "0123456789012"], [" 49023705 ", "49023705"], ["", null]])("JAN %s は保存できる", (t, jan) => {
  expect(parseJan(t)).toEqual({ ok: true, jan });
});
test.each(["012345678901", "49O2370551234", "1234-5678"])("JAN %s は拒否する", (t) => expect(parseJan(t).ok).toBe(false));
```

```tsx
test("別の機種の版を追加すると、版と1本目をまとめて送る", async () => {});
test("移し先の候補に今の作品は出ず、ひらがなで探せる", async () => {});
test("新しい作品として独立させると moveEdition(id, null) を呼び、返ったIDの詳細へ進む", async () => {});
test("版が1つだけの作品では、移すと作品が消えると出す", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/detail`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装し、WorkPage のボタンにつなぐ**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: edit, add, and move editions between works"
```

### Task 9: ゲーム機の詳細

**Files:**
- Create: `src/routes/ConsolePage.tsx`, `src/routes/detail/UnitDialog.tsx`, `src/routes/detail/ConsoleModelDialog.tsx`
- Modify: `src/App.tsx`（`/consoles/:modelId`）
- Test: `src/routes/ConsolePage.test.tsx`

**Interfaces:**
- Consumes: Task 4 の API、Task 7 の `DeleteDialog`、Task 8 の `parseJan`
- Produces:
  - `/consoles/:modelId`。上に `CoverArt`（大）、`consoleTitle`、機種バッジ、型番、JAN、合計の台数、「機種の情報を直す」「もう1台追加」。その下に1台ごとの行（状態メーター、箱・説明書・付属品、メモ、「編集」「削除」）
  - `<UnitDialog>` — 状態（必須）、箱あり・説明書あり・付属品あり、メモ
  - `<ConsoleModelDialog>` — 機種、型番、色・エディション、JAN（`parseJan`）
  - 最後の1台の削除の確認文は「最後の1台なので、「…」も一覧から消えます。」。消したら一覧へ戻る

- [ ] **Step 1: Write the failing tests**

```tsx
test("1台ごとに状態と箱・説明書・付属品を出す", async () => {});
test("もう1台追加は状態を選ぶまで保存できない", async () => {});
test("最後の1台を消すと確認文に一覧から消えると出し、消したら一覧へ戻る", async () => {});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun run test --run src/routes/ConsolePage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 上の Interfaces どおりに実装する**

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun run test --run && bun run lint && bun run typecheck`
Expected: すべて成功

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "feat: add the console detail with unit editing"
```

### Task 10: 仕上げ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-game-collection-design.md`（「実装計画で確定したこと」に P2 の決定を足す）、`DESIGN.md`（選択色、機種の色、見本の確認が済んだこと）

- [ ] **Step 1: 手元で目で確かめる**

手元の Supabase に確認用のアカウントを作り（`bun run user:create`）、`bun run seed:sample <email>` で見本データを入れる。`supabase status -o env` の `API_URL` と `PUBLISHABLE_KEY` を `VITE_SUPABASE_URL`・`VITE_SUPABASE_PUBLISHABLE_KEY` として渡して `bun run dev` を起動し、ブラウザで次を確かめる：絞り込み・件数・すべて外す・検索・並び順、詳細から戻ったときに条件が残る、1本の追加・編集・削除、版の追加・付け替え、ゲーム機の詳細、幅375pxでの表示、ライトとダーク（`<html>` に `dark` を付けて）。条件を切り替えて配置がずれないこと。Mac で `bun run tauri dev` を起動し、同じ一覧が出ることも確かめる

- [ ] **Step 2: 全部のテストとチェックを走らせる**

Run: `bun run test --run && bun run test:integration && supabase test db && bun run --cwd relay test --run && bun run lint && bun run typecheck && bun run build && cargo test --manifest-path src-tauri/Cargo.toml`
Expected: すべて成功

- [ ] **Step 3: 設計書と DESIGN.md を更新してコミット**

```bash
git add docs DESIGN.md
git commit -m "docs: record P2 decisions in the spec and DESIGN.md"
```

- [ ] **Step 4: 手元の Codex でレビューし、指摘を1件ずつ判断する**

Run: `codex review --base main`
直すものは直してテストを走らせ直してからコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く

- [ ] **Step 5: Claude の最終レビュー（superpowers:requesting-code-review）を受けて直す**

- [ ] **Step 6: ブランチをプッシュして CI が通るのを確かめ、プルリクエストを作る（superpowers:finishing-a-development-branch で「プッシュしてプルリクエストを作る」）。マージは持ち主の依頼を待つ**
