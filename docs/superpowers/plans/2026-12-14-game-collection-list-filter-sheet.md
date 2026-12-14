# 幅の狭い画面での一覧の絞り込み（イシュー #17）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 幅 600px 未満の一覧で、左メニューの代わりに「絞り込み」ボタンと下からのシートを出し、一覧を開いたときにすぐ棚が見えるようにする。

**Architecture:** シートは Radix の Dialog（`radix-ui` の `Dialog`）を直接使う新しい部品 `FilterSheet` にし、中身は今の `FilterSidebar` をそのまま入れる。ボタンとシートは 600px 未満でだけ見せ（`min-[600px]:hidden`）、`aside` は 600px 未満で隠す（`max-[600px]:hidden`）。絞り込みの状態は今のまま `ListPage` が URL に持ち、シートは同じ `toggle` と「すべて外す」を呼ぶだけ。

**Tech Stack:** 既存のまま（Vite＋React、Tailwind CSS v4、shadcn/ui＋radix-ui、lucide-react、Vitest＋Testing Library、Playwright）。

**Spec:** `docs/superpowers/specs/2026-12-14-game-collection-list-filter-sheet-design.md`（決めたことの正本）。見た目の決まりは `DESIGN.md`。

## Global Constraints

- このプルリクエストはイシュー #17 だけ。ほかの直しは混ぜない（#62・#57・#32 は別のセッションで進めている）
- 600px 以上の左メニュー（`aside`、幅 288px）の見た目と動きは変えない。絞り込みの中身・組み合わせ・件数・URL（`src/collection/filters.ts`・`listParams.ts` の動き）は変えない
- 幅の境目は今の画面と同じ：狭い側 `max-[600px]:`（`width < 600px`）、広い側 `min-[600px]:`。JS では `window.matchMedia("(min-width: 600px)")`
- シートと幕の下の端は `bottom-[calc(56px+env(safe-area-inset-bottom))]`（下のタブ `z-40` の上。タブを覆わない）
- 画面の文言：ボタン「絞り込み」（選んだ数があるときの名前は `絞り込み（N件）`）、シートの見出し「絞り込み」、「すべて外す」、×の名前「閉じる」、下のボタン「N作品を見る」、600px 未満の案内「「絞り込み」で条件をえらべます。ひらがな・カタカナ、全角・半角は区別しません」
- 選択の色は `--selection`／`--selection-soft` だけ。新しい色は足さない
- テストは `bun run test --run`、E2E は `mise exec -- bun run e2e:web`（ほかの worktree と同時なら `E2E_WEB_PORT`・`E2E_RELAY_PORT` を変える）。`bun test` は使わない。コミットの前に `git config user.email` が `4836069+yamarag@users.noreply.github.com` であることを確かめる

## Review Focus

- シートを開いたまま画面が 600px 以上になった（iPad の回転、ウィンドウを広げる）：シートは閉じ、左メニューが出る（Task 1 のテスト）
- 機種が多くシートの中身が画面より長い：中だけが縦に動き、「N作品を見る」は画面の中に見えたまま（Task 2 の E2E で、ボタンが画面内にあることを確かめる）
- iPhone の safe-area：シートの下の端は下のタブの上の端より上（Task 2 の E2E で位置を比べる）
- 読み込み前（棚がまだない）：ボタンは出すが押せない。出たり消えたりして配置がずれない（Task 1 のテスト）
- シートの「すべて外す」：条件は外れるが、探す欄の文字は残る（Task 1 のテスト）

---

### Task 1: 「絞り込み」ボタンとシート

**Files:**
- Create: `src/routes/list/FilterSheet.tsx`
- Modify: `src/collection/filters.ts`、`src/routes/list/ListToolbar.tsx`、`src/routes/list/ActiveFilters.tsx`、`src/routes/ListPage.tsx`
- Test: `src/collection/filters.test.ts`、`src/routes/ListPage.test.tsx`

**Interfaces:**
- Produces:
  - `activeFilterCount(filters: Filters): number`（`src/collection/filters.ts`）— `kind`・`platform`・`condition`・`format`・`extras` の要素数の合計。`q` は数えない
  - `FilterSheet({ activeCount: number; total: number; disabled?: boolean; onClear: () => void; children: ReactNode })`（`src/routes/list/FilterSheet.tsx`）— 開閉は中で持つ。ボタン（`min-[600px]:hidden`）とシートを出す。開いている間だけ `matchMedia("(min-width: 600px)")` の `change` で `matches` が真なら閉じる
  - `ListToolbar` に `filterButton?: ReactNode` を足す。探す欄と同じ行（探す欄の右）に置く。探す欄とボタンを `flex-[1_1_280px]` の入れ物に入れ、探す欄は `min-w-0 flex-1`（600px 以上はボタンが隠れるので今と同じ見た目）

- [ ] **Step 1: 落ちるテストを書く**

`filters.test.ts`：

```ts
test("activeFilterCount は検索の文字を数えず、選んだ項目の数を返す", () => {
  const f = { ...emptyFilters(), q: "ドラゴン", platform: new Set(["sw", "ps4"]), extras: new Set(["box"]) };
  expect(activeFilterCount(f)).toBe(3);
  expect(activeFilterCount(emptyFilters())).toBe(0);
});
```

`ListPage.test.tsx`（`sheet = () => screen.getByRole("dialog", { name: "絞り込み" })`）：

- `test("絞り込みボタンでシートが開き、チェックするとすぐ棚が変わり、シートは開いたまま")`：`button "絞り込み"` を押す → `within(sheet())` の `checkbox "PlayStation 4"` を押す → `shelfTitles()` が `["あおぞらパズル"]`、`sheet()` がまだある、`button "絞り込み（1件）"` がある、`within(sheet())` に `button "1作品を見る"`
- `test("シートの「N作品を見る」で閉じ、ボタンに戻る")`：開いて `1作品を見る`（Switch とソフトと 5 で1件にする必要はない。何も選ばずに `4作品を見る`）を押す → `queryByRole("dialog")` が null、`button "絞り込み"` にフォーカス
- `test("シートのすべて外すは条件だけを外し、探す欄の文字は残す")`：`/?q=ほし&platform=sw` で開く → シートに `button "すべて外す"` がある → 押す → `url()` が `/?q=%E3%81%BB%E3%81%97`（`q` だけ。今の `toListParams` の書き方に合わせる）、`searchbox` の値は `ほし`。何も選んでいないときシートに「すべて外す」はない
- `test("シートを開いたまま画面が 600px 以上になったら閉じる")`：`vi.spyOn(window, "matchMedia")` で `addEventListener` の `change` の受け手を取っておく偽物を返す → 開く → 受け手を `{ matches: true }` で呼ぶ（`act` で包む）→ `queryByRole("dialog")` が null
- `test("読み込み中は絞り込みボタンを押せない")`：`renderList("/", () => new Promise(() => {}))` → `button "絞り込み"` が `toBeDisabled()`
- 既存の「機種を選ぶと…」に、600px 未満向けの案内 `getByText("「絞り込み」で条件をえらべます。ひらがな・カタカナ、全角・半角は区別しません")` があり、条件を選ぶと消えることを足す

- [ ] **Step 2: 落ちることを確かめる**

Run: `bun run test --run src/collection/filters.test.ts src/routes/ListPage.test.tsx`
Expected: FAIL（`activeFilterCount` がない、`button "絞り込み"` が見つからない）

- [ ] **Step 3: 実装する**

- `activeFilterCount` を `filters.ts` に足す
- `FilterSheet.tsx`：`import { Dialog as DialogPrimitive } from "radix-ui"`。`Trigger` は `Button variant="outline"`、高さ 44px（`h-11 rounded-xl`）、lucide の `SlidersHorizontal`＋「絞り込み」。`activeCount > 0` なら `aria-label={`絞り込み（${activeCount}件）`}`、選択の色（`border-selection bg-selection-soft text-selection`）、数の丸（`bg-selection text-primary-foreground`、`tabular-nums`、`aria-hidden`）。`Overlay`：`fixed inset-x-0 top-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-50 bg-black/10`＋フェード。`Content`：`fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-50 flex max-h-[calc(100dvh-56px-env(safe-area-inset-bottom)-64px)] flex-col rounded-t-[22px] border border-b-0 bg-popover`、`data-open:slide-in-from-bottom` と `motion-reduce:animate-none`、`aria-describedby={undefined}`。中は上から：つまみ（飾り、`aria-hidden`）、見出し行（`DialogPrimitive.Title`「絞り込み」、`activeCount > 0` のとき「すべて外す」、`Close` の×「閉じる」）、`overflow-y-auto` の中身（`children`）、下の行（`Close asChild` の主なボタン `h-12 w-full`「{total}作品を見る」）
- `ListToolbar`：`filterButton` を探す欄の右に置く（上の Interfaces）
- `ActiveFilters`：何も選んでいないときの案内を2つにし、今の文を `max-[600px]:hidden`、600px 未満の文を `hidden max-[600px]:inline` で出す
- `ListPage`：`aside` に `max-[600px]:hidden`。`ListToolbar` に `filterButton={<FilterSheet activeCount={activeFilterCount(filters)} total={visible.length} disabled={!collection} onClear={…今の onClear と同じ…}>{collection && <FilterSidebar … />}</FilterSheet>}`。`onClear` は `ActiveFilters` と同じ関数を1つにまとめて両方に渡す

- [ ] **Step 4: 通ることを確かめる**

Run: `bun run test --run`、`bun run lint`、`bun run typecheck`
Expected: すべて PASS（既存の一覧のテストも、`aside` を CSS で隠すだけなので通る）

- [ ] **Step 5: コミット**

```bash
git add src/collection/filters.ts src/collection/filters.test.ts src/routes/list/FilterSheet.tsx src/routes/list/ListToolbar.tsx src/routes/list/ActiveFilters.tsx src/routes/ListPage.tsx src/routes/ListPage.test.tsx
git commit -m "feat(list): open filters in a bottom sheet on narrow screens (#17)"
```

### Task 2: E2E（iPhone の画面サイズ）

**Files:**
- Modify: `e2e/web/list-detail.spec.ts`

**Interfaces:**
- Consumes: Task 1 の名前（`button "絞り込み"`／`"絞り込み（N件）"`、`dialog "絞り込み"`、`"N作品を見る"`）。下のタブは `navigation "タブ"`

- [ ] **Step 1: テストを書き直す**

「検索と絞り込みでしぼれる」を `async ({ page, isMobile })` にし、絞り込みの場所を切り替える：PC は今の `complementary "絞り込み"`、iPhone は `button "絞り込み"` を押して開いた `dialog "絞り込み"`。iPhone では次も確かめる：

- 開く前に、`complementary "絞り込み"` が見えない、棚の最初のリンクが `toBeInViewport()`
- 開いたら、`dialog` の `boundingBox()` の下の端 ≤ `navigation "タブ"` の上の端、`"N作品を見る"` が `toBeInViewport()`
- 最後に `"0作品を見る"` を押す → `dialog` が隠れる、`button "絞り込み（1件）"` が見える、棚のリンクが0

PC では `button "絞り込み"` が見えないことを確かめる。流れは今と同じ（ドラゴンで探す → PS4 → PS4 を外して Switch）

- [ ] **Step 2: 走らせる**

Run: `mise exec -- bun run e2e:web`（ほかの worktree と同時なら `E2E_WEB_PORT=4183 E2E_RELAY_PORT=8798` を付ける）
Expected: chrome と iphone の両方で PASS

- [ ] **Step 3: コミット**

```bash
git add e2e/web/list-detail.spec.ts
git commit -m "test(e2e): filter the list from the sheet on iPhone (#17)"
```

### Task 3: DESIGN.md

**Files:**
- Modify: `DESIGN.md`

- [ ] **Step 1: 書き直す**

「左メニュー」の「600px未満では一覧の上に置く」を、シートの決まり（ボタンの場所と数、シートの位置・高さ・閉じ方、すぐ棚が変わること、600px 未満の案内）に直す。デザインの見直し（#19〜#22）で使えるよう、良くなった点を書く：開いてすぐ主役（棚）が見える、PC と同じ部品を出し分けて動きをそろえた、固定の下のタブとは高さを足して重ねない、狭い画面の文言（「左の…」）を画面に合わせた

- [ ] **Step 2: コミット**

```bash
git add DESIGN.md
git commit -m "docs: describe the narrow-screen filter sheet in DESIGN.md (#17)"
```

### Task 4: 確かめてプルリクエストを作る

- [ ] **Step 1:** `bun run test --run`、`bun run lint`、`bun run typecheck`、`bun run format` の確認、`mise exec -- bun run e2e:web` がすべて通る
- [ ] **Step 2:** `codex review --base main` を走らせ、指摘を1件ずつ判断する（直すものは直してテストを走らせ直してコミット、直さないものは本文の「Codexの指摘で直さなかったもの」に書く）
- [ ] **Step 3:** Claude の最終レビュー（ブランチ全体）。指摘を直す
- [ ] **Step 4:** プッシュして CI が通るのを確かめ、プルリクエストを作る（本文に `Closes #17`）。Codex の自動レビューを待って1件ずつ対応し、`gh pr view <番号> --json mergeable` でコンフリクトがないことを確かめる。マージは持ち主の依頼を待つ
