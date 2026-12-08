# 詳細画面での画像の編集（イシュー #31）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 詳細画面から、版（機種の情報）のパッケージ画像の差し替え・外す、作品の代表画像の選択、1本（1台）の状態の写真の追加・削除をできるようにし、写真付きの1本をダウンロード版に変えると英語のエラーで止まる不具合を直す。

**Architecture:** 新しい画像は先に端末で縮小して中継役に保存し（`uploadImageSource`）、その imageKey をデータベースの関数（`update_copy`・`update_console_unit`・`update_edition`、`security invoker`）に渡して、項目・写真・代表画像を1回の処理で書き換える。機種の情報は1行だけなので、今の update に `image_key` を足す。画面は既存のダイアログに、登録画面の `PhotoPicker`・`CoverPicker`（任意の引数を足す）を置く。

**Tech Stack:** 既存のまま（Vite＋React、Tailwind CSS v4、shadcn/ui、TanStack Query、Vitest＋Testing Library、Supabase＋pgTAP）。

**Spec:** `docs/superpowers/specs/2026-12-08-game-collection-image-editing-design.md`（持ち主と決めたこと・代表画像の決まり・関数の手順はここが正本）。全体の設計書は `2026-11-30-game-collection-design.md`。

## Global Constraints

- このプルリクエストはイシュー #31 だけ。ほかの直し（#32 の機種の欄の高さなど）は混ぜない
- 新しい関数は `language plpgsql security invoker set search_path = ''`。対象がなければ `raise exception '... not found' using errcode = 'P0002'`。実行権は `public`・`anon` から外し、`authenticated` に付ける
- テーブル定義とトリガーは変えない。足すのは関数のマイグレーション `supabase/migrations/20261208120000_image_editing_functions.sql` だけ
- 手元の Supabase は共有している。マイグレーションは `mise exec -- supabase migration up` で足すだけ。`supabase db reset` はしない。動いていない・ポートがぶつかるときは自分で起動せず、持ち主に知らせる
- 登録画面の部品（`src/routes/register/PhotoPicker.tsx`・`CoverPicker.tsx`）は、任意の引数を足すだけにする。登録画面（`FormStep.tsx`・`WishFormStep.tsx`・`src/register/save.ts`）は変えない（#36 が別のセッションで登録画面を触っている）。変えた内容はプルリクエストの本文に書く
- 画面の文言（設計書のとおり）：「保存すると写真はすべて外れます」「ダウンロード版には写真を付けられません」「中継役のURLが設定されていないので、画像は付けられません」「元の画像に戻す」「作品の代表画像にする」「画像を保存できませんでした：…」「写真は5枚までです」
- 写真は1本（1台）につき合わせて5枚まで（`PHOTO_MAX = 5`）
- テストは `bun run test --run`（単体）、`bun run test:integration`（結合）、`mise exec -- supabase test db`（pgTAP）。`bun test` は使わない。コミットの前に `git config user.email` が `4836069+yamarag@users.noreply.github.com` であることを確かめる

## Review Focus

- ダウンロード版を選んだうえで新しい写真も選んでいた：写真は1枚も中継役に保存せず、関数がその1本の写真をすべて消す（Task 5 のテスト）
- 写真の保存が2枚目で失敗した：データは何も書き換えず、ダイアログは開いたまま「画像を保存できませんでした：…」（Task 4 のテスト）
- 5枚あるうち2枚を外して2枚足す：消してから足すので、上限のトリガーに当たらない（Task 1 の pgTAP）
- ほかの画面で消された写真のIDを外そうとした：ないIDは無視して保存できる（Task 1 の pgTAP）
- 保存済みの写真の署名URLがまだ届いていない：枠だけ出し、×は押せる（Task 3 のテスト）

---

### Task 1: データベースの関数

**Files:**
- Create: `supabase/migrations/20261208120000_image_editing_functions.sql`
- Create: `supabase/tests/23_image_editing_functions.test.sql`

**Interfaces:**
- Produces:
  - `public.update_copy(p_copy_id uuid, p_format text, p_condition smallint, p_has_box boolean, p_has_manual boolean, p_memo text, p_remove_photo_ids uuid[], p_add_photo_keys text[]) returns void`
  - `public.update_console_unit(p_unit_id uuid, p_condition smallint, p_has_box boolean, p_has_manual boolean, p_has_accessories boolean, p_memo text, p_remove_photo_ids uuid[], p_add_photo_keys text[]) returns void`
  - `public.update_edition(p_edition_id uuid, p_platform_id uuid, p_edition_name text, p_jan text, p_set_image boolean, p_image_key text, p_cover boolean) returns void`

- [ ] **Step 1: pgTAP のテストを書く**

`21_registration_functions.test.sql` と同じ形（利用者A・B、`function_privs_are`、`set local role`）。テスト：

- 権限：3つとも `anon` は実行できず（`42501`）、`authenticated` は実行できる
- `update_copy`：項目を書き換え、`p_remove_photo_ids` の写真だけ消え、`p_add_photo_keys` が渡した順（`created_at` の昇順）で足される
- `update_copy`：ほかの1本の写真のIDを `p_remove_photo_ids` に入れても、その写真は残る。存在しないIDは無視して成功する
- `update_copy`：写真2枚の1本を `p_format = 'download'` にすると、写真が0枚になり、形態が download になる（`p_remove_photo_ids` は空）
- `update_copy`：写真5枚のうち2枚を外して2枚足すと、成功して5枚
- `update_copy`：写真4枚に2枚足すと `photo limit exceeded` で失敗し、項目も写真も元のまま
- `update_copy`：ないIDは `P0002`、Bの1本を指しても `P0002`（見えない）
- `update_console_unit`：項目の書き換え、写真の削除・追加、ないIDで `P0002`
- `update_edition`（作品に版 E1・E2 があり、機種の並び順は E1 の機種が先）：
  - `p_set_image = false` なら `image_key` は変わらず、版の名前などだけ変わる
  - E1 が代表（cover = E1 の画像）で、E1 を新しい画像に差し替えると、cover も新しい画像になる
  - E1 が代表で E1 の画像を外す（`p_set_image = true, p_image_key = null`）と、cover は E2 の画像になる。E2 にも画像がなければ null
  - E1 が代表で `p_cover = false` にすると、cover は E2 の画像になる
  - E2 で `p_cover = true` にすると、cover は E2 の画像になる
  - cover が null の作品で画像を付けると cover になる。同じ場合でも `p_cover = false` なら cover は null のまま
  - cover がほかの版の画像のとき、E1 を差し替えても cover は変わらない
  - ないIDは `P0002`

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `mise exec -- supabase test db`
Expected: FAIL（関数がない）

- [ ] **Step 3: マイグレーションを書く**

先頭のコメントは既存の関数のマイグレーションに合わせる。手順と代表画像の決まりは設計書の「データベースの関数」のとおり。

- `update_copy`：1本を `for update` でロック →（download なら全部、そうでなければ指定のうちその1本の分を）写真を消す → 1本を update → 写真を足す（`created_at` は `now() + ord * interval '1 microsecond'`）
- `update_edition`：版を読んで old とその作品を得る → 作品を `for update` でロック → 版を update（`p_set_image` のときだけ `image_key`）→ 代表画像の決まりで cover を決めて書き換える。「ほかの版」は同じ作品でこの版以外、`image_key is not null`、`platforms.sort_order`、次に `editions.created_at` の順の最初
- `revoke execute ... from public, anon` と `grant execute ... to authenticated` を3つに

- [ ] **Step 4: 手元の Supabase に足して、テストが通るのを確かめる**

Run: `mise exec -- supabase migration up && mise exec -- supabase test db`
Expected: PASS（既存のテストも含めてすべて）

- [ ] **Step 5: コミット**

```bash
git add supabase/migrations/20261208120000_image_editing_functions.sql supabase/tests/23_image_editing_functions.test.sql
git commit -m "feat(db): add update_copy, update_console_unit and update_edition functions"
```

### Task 2: CollectionApi の変更とエラーの文

**Files:**
- Modify: `src/collection/api.ts`
- Test: `src/collection/api.test.ts`
- Create: `tests/integration/image-editing-api.test.ts`

**Interfaces:**
- Consumes: Task 1 の3つの関数
- Produces（`src/collection/api.ts`）：
  - `export type PhotoChanges = { removeIds: string[]; addKeys: string[] }`
  - `export type ImageChange = { kind: "keep" } | { kind: "set"; imageKey: string | null }`
  - `updateCopy(copyId: string, input: CopyInput, photos?: PhotoChanges): Promise<void>`（省略時は空の変更）
  - `updateConsoleUnit(unitId: string, input: UnitInput, photos?: PhotoChanges): Promise<void>`
  - `updateEdition(editionId: string, input: EditionInput, image?: ImageChange, cover?: boolean | null): Promise<void>`（省略時は keep・null）
  - `updateConsoleModel(modelId: string, input: ConsoleModelInput, image?: ImageChange): Promise<void>`

- [ ] **Step 1: 単体テストを書く（`api.test.ts`）**

既存の「パッケージからダウンロードに直すと…」は `rpc` を見る形に書き換える。

- `updateCopy("c1", download, undefined)` → `rpc("update_copy", { p_copy_id: "c1", p_format: "download", p_condition: null, p_has_box: null, p_has_manual: null, p_memo: "", p_remove_photo_ids: [], p_add_photo_keys: [] })`
- `updateCopy` に `{ removeIds: ["ph1"], addKeys: ["k1"] }` → `p_remove_photo_ids: ["ph1"], p_add_photo_keys: ["k1"]`
- `updateConsoleUnit` → `rpc("update_console_unit", { p_unit_id, p_condition, p_has_box, p_has_manual, p_has_accessories, p_memo, p_remove_photo_ids, p_add_photo_keys })`
- `updateEdition("e1", input)` → `rpc("update_edition", { p_edition_id: "e1", p_platform_id, p_edition_name, p_jan, p_set_image: false, p_image_key: null, p_cover: null })`
- `updateEdition("e1", input, { kind: "set", imageKey: null }, false)` → `p_set_image: true, p_image_key: null, p_cover: false`
- `updateConsoleModel("m1", input, { kind: "set", imageKey: "k" })` → `update` に `image_key: "k"` が入る。`{ kind: "keep" }` や省略なら `image_key` を送らない
- エラーの文：`rpc` が `{ message: "download copies cannot have photos" }` を返すと「保存できませんでした：ダウンロード版には写真を付けられません」、`"photo limit exceeded"` は「保存できませんでした：写真は5枚までです」
- `code: "P0002"` なら `NotFoundError`（既存の扱いのまま）

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/collection/api.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

`check` の前で、英語の理由を日本語に置き換える表（2つ）を引く。`updateCopy`・`updateConsoleUnit`・`updateEdition` は `rpc` を使う。`updateConsoleModel` は今の `update` に、`image.kind === "set"` のときだけ `image_key` を足す。

- [ ] **Step 4: 単体テストが通るのを確かめる**

Run: `bun run test --run src/collection/api.test.ts`
Expected: PASS

- [ ] **Step 5: 結合テストを書いて通す**

`registration-api.test.ts` の `setup` と同じ形で、`registerSoftware` で写真2枚の1本を作り、次を確かめる。
- `updateCopy` で1枚外して1枚足すと、`fetchCollection` の写真が [残った1枚, 足した1枚] の順になる
- `updateCopy` でダウンロード版にすると写真が0枚
- `registerSoftware` を2回呼んで同じ作品に版を2つ作り（画像 img-a・img-b、代表は img-a）、1つ目の版を `updateEdition(..., { kind: "set", imageKey: null })` すると、作品の `coverImageKey` が img-b になる
- `registerConsole` で1台作り、`updateConsoleUnit` で写真を足し、`updateConsoleModel(..., { kind: "set", imageKey: "img-m" })` で機種の情報の画像が変わる

Run: `bun run test:integration`
Expected: PASS

- [ ] **Step 6: コミット**

```bash
git add src/collection/api.ts src/collection/api.test.ts tests/integration/image-editing-api.test.ts
git commit -m "feat(collection): save photo and image changes through the new functions"
```

### Task 3: 登録画面の部品に任意の引数を足す

**Files:**
- Modify: `src/routes/register/PhotoPicker.tsx`
- Modify: `src/routes/register/CoverPicker.tsx`
- Create: `src/routes/register/PhotoPicker.test.tsx`
- Create: `src/routes/register/CoverPicker.test.tsx`

**Interfaces:**
- Produces:
  - `PhotoPicker` に `saved?: { id: string; url: string | undefined }[]` と `onRemoveSaved?: (id: string) => void`。保存済みを先に、新しい写真を後に並べ、番号（「写真n」「写真nを外す」）は通しで振る。見出しの数と選べる残りは `saved.length + value.length` で数える。`disabledReason` があるときは、保存済みの×も押せない（新しい写真の×は今のまま）
  - `CoverPicker` に `saved?: { url: string | undefined; selected: boolean; onSelect: () => void }`。`saved.selected` なら、見本に `saved.url`（なければ空の枠）を出し、「画像なし」を押せる。選ばれていないときは「元の画像に戻す」を出し、押すと `onSelect`

- [ ] **Step 1: テストを書く**

- PhotoPicker：`saved` に2枚、`value` に1枚、`max` 5 → 見出し「写真（3/5）」、`写真1`・`写真2` が保存済みの URL、`写真3` が新しい写真。「写真1を外す」で `onRemoveSaved("ph1")`
- PhotoPicker：保存済み4枚＋新しい2枚を選ぶと、1枚だけ足され「写真は5枚までです」
- PhotoPicker：保存済みの `url` が undefined でも、枠と「写真1を外す」が出て押せる
- PhotoPicker：`disabledReason` があると、保存済みの×は押せず、理由の文が出る
- PhotoPicker：`saved` を渡さないと今までどおり（見出し「写真（0/5）」、選んだ写真が並ぶ）
- CoverPicker：`saved.selected` のとき見本の画像が `saved.url`、「元の画像に戻す」は出ない、「画像なし」で `onChange(null)`
- CoverPicker：`value` がファイルで `saved.selected` が false のとき「元の画像に戻す」が出て、押すと `onSelect`
- CoverPicker：`saved` を渡さないと、`value` が null のとき「画像なし」は押せない（今までどおり）

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/routes/register/PhotoPicker.test.tsx src/routes/register/CoverPicker.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

- [ ] **Step 4: 足したテストと登録画面のテストが通るのを確かめる**

Run: `bun run test --run src/routes/register src/routes/RegisterPage.test.tsx src/routes/WishlistPage.test.tsx`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/routes/register/PhotoPicker.tsx src/routes/register/CoverPicker.tsx src/routes/register/PhotoPicker.test.tsx src/routes/register/CoverPicker.test.tsx
git commit -m "feat(register): let PhotoPicker and CoverPicker show saved images"
```

### Task 4: 画像を保存してから書き換える処理

**Files:**
- Create: `src/routes/detail/imageEdits.ts`
- Test: `src/routes/detail/imageEdits.test.ts`

**Interfaces:**
- Consumes: Task 2 の `CollectionApi` の4つのメソッドと型、`uploadImageSource`（`src/images/upload.ts`）
- Produces（`src/routes/detail/imageEdits.ts`）：
  - `export const PHOTO_MAX = 5`
  - `export const NO_RELAY = "中継役のURLが設定されていないので、画像は付けられません"`
  - `export type PhotoEdit = { removeIds: string[]; addFiles: File[] }`
  - `export type CoverDraft = { kind: "saved" } | ImageSource | null`（`saved` は今の保存済み画像のまま）
  - `export type EditDeps = { api: CollectionApi; relay: RelayApi | null; codec?: ImageCodec }`
  - `saveCopyEdit(deps: EditDeps, copyId: string, input: CopyInput, edit: PhotoEdit): Promise<void>`
  - `saveUnitEdit(deps: EditDeps, unitId: string, input: UnitInput, edit: PhotoEdit): Promise<void>`
  - `saveEditionEdit(deps: EditDeps, editionId: string, input: EditionInput, cover: CoverDraft, savedKey: string | null, makeCover: boolean | null): Promise<void>`
  - `saveConsoleModelEdit(deps: EditDeps, modelId: string, input: ConsoleModelInput, cover: CoverDraft, savedKey: string | null): Promise<void>`

- [ ] **Step 1: テストを書く**

`src/register/save.test.ts` の偽の api・relay・codec と同じ形。
- `saveCopyEdit`：新しい写真2枚を1枚ずつ保存し、`updateCopy(id, input, { removeIds, addKeys: ["key-1", "key-2"] })`
- `saveCopyEdit`：`input.format === "download"` なら `uploadImage` を呼ばず、`updateCopy(id, input, { removeIds: [], addKeys: [] })`
- `saveCopyEdit`：2枚目の保存に失敗すると「画像を保存できませんでした：…」を投げ、`updateCopy` は呼ばない
- `saveCopyEdit`：新しい写真があり中継役がなければ、`NO_RELAY` を含むエラーを投げ、`updateCopy` は呼ばない
- `saveUnitEdit`：`updateConsoleUnit` に同じ形で渡す
- `saveEditionEdit`：`{ kind: "saved" }` → `updateEdition(id, input, { kind: "keep" }, makeCover)`
- `saveEditionEdit`：null で `savedKey` が null → `{ kind: "keep" }`。null で `savedKey` あり → `{ kind: "set", imageKey: null }`
- `saveEditionEdit`：URL の画像 → `fetchImage` してから保存し `{ kind: "set", imageKey: "key-1" }`。失敗すると「画像を保存できませんでした：…」を投げ、`updateEdition` は呼ばない
- `saveConsoleModelEdit`：`updateConsoleModel` に同じ規則の `ImageChange` を渡す

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/routes/detail/imageEdits.test.ts`
Expected: FAIL

- [ ] **Step 3: 実装する**

写真は1枚ずつ順に保存する（同時に縮小すると端末のメモリを使いすぎるため。登録と同じ）。失敗の文は `画像を保存できませんでした：${理由}`。

- [ ] **Step 4: テストが通るのを確かめる**

Run: `bun run test --run src/routes/detail/imageEdits.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/routes/detail/imageEdits.ts src/routes/detail/imageEdits.test.ts
git commit -m "feat(detail): upload new images before saving edits"
```

### Task 5: 「この1本を編集」の写真と、ダウンロード版に変えたとき

**Files:**
- Modify: `src/routes/detail/CopyDialog.tsx`
- Modify: `src/routes/WorkPage.tsx`
- Test: `src/routes/WorkPage.test.tsx`

**Interfaces:**
- Consumes: Task 3 の `PhotoPicker` の引数、Task 4 の `saveCopyEdit`・`PhotoEdit`・`PHOTO_MAX`・`NO_RELAY`
- Produces：`CopyDialog` の編集のときの引数 `photos: Photo[]`、`photoUrls: ImageUrls`、`canUpload: boolean`、`onSave: (input: CopyInput, edit: PhotoEdit) => Promise<void>`。追加のとき（`mode: "add"`）は今のまま（写真の欄なし、`onSave(input)`）。`CopyFields` は変えない（版の追加でも使うため）

- [ ] **Step 1: テストを書く（`WorkPage.test.tsx`）**

`renderWork` に写真つきのコレクションと `fakeSigningRelay` を渡す（既存の「表紙に版の画像を出し…」の形）。画像の縮小は `FormStep.test.tsx` と同じく `vi.mock("@/images/resize", …)` で差し替える。
- 編集を開くと、写真の欄が「写真（1/5）」で、保存済みの写真が小さい画像の URL（`https://r2.test/t/photo-1`）で出る
- 「写真1を外す」→「保存」で `updateCopy("c1", input, { removeIds: ["ph1"], addKeys: [] })`
- 「写真を選ぶ」でファイルを1枚選んで保存すると、`uploadImage` の後に `addKeys: ["key"]` で `updateCopy`
- 写真のある1本でダウンロード版を選ぶと「保存すると写真はすべて外れます」が出て、写真の欄は押せない。保存すると `updateCopy("c1", { format: "download", memo }, { removeIds: [], addKeys: [] })` で、`uploadImage` は呼ばない
- 写真のない1本でダウンロード版を選ぶと「ダウンロード版には写真を付けられません」
- パッケージ版に戻すと、外す前の写真の並びに戻る
- 中継役がない（`relay` なし）と、写真の欄に `NO_RELAY` の文が出て押せない
- 「もう1本追加」には写真の欄が出ない
- 既存の「ダウンロードに切り替えると状態と付属を押せず…」などのテストは、`updateCopy` の第3引数が増えた分だけ直す

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/routes/WorkPage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

- `CopyDialog`：編集のとき、下書きに「残す保存済み写真のID」と「新しいファイル」を持つ。ダウンロード版のときは `PhotoPicker` の `disabledReason` を、写真が残っていれば「保存すると写真はすべて外れます」、なければ「ダウンロード版には写真を付けられません」にする。`canUpload` が false なら `NO_RELAY`。保存では `{ removeIds: 外したID, addFiles: 新しいファイル }` を渡す（ダウンロード版のときに空にするのは `saveCopyEdit` の役目）
- `WorkPage`：`useRelayApi()` を取り、`updateCopy` の mutation を `saveCopyEdit({ api, relay }, …)` にする。`useImageUrls` に各版の `imageKey` も足す（Task 6 で使う）

- [ ] **Step 4: テストが通るのを確かめる**

Run: `bun run test --run src/routes/WorkPage.test.tsx`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/routes/detail/CopyDialog.tsx src/routes/WorkPage.tsx src/routes/WorkPage.test.tsx
git commit -m "feat(detail): add and remove photos when editing a copy"
```

### Task 6: 「版を直す」のパッケージ画像と代表画像

**Files:**
- Modify: `src/routes/detail/EditionDialog.tsx`
- Modify: `src/routes/WorkPage.tsx`
- Test: `src/routes/WorkPage.test.tsx`、`src/routes/detail/EditionDialog.test.tsx`

**Interfaces:**
- Consumes: Task 3 の `CoverPicker` の `saved`、Task 4 の `saveEditionEdit`・`CoverDraft`・`NO_RELAY`
- Produces：`EditionDialog` の編集のときの引数 `image: { savedKey: string | null; savedUrl: string | undefined; otherEditionHasImage: boolean; isCover: boolean }`、`canUpload: boolean`、`onSave: (edition: EditionInput, cover: CoverDraft, makeCover: boolean | null) => Promise<void>`。追加のときは今のまま

- [ ] **Step 1: テストを書く**

- 版を直すを開くと、パッケージ画像の見本が今の画像の元画像の URL（`https://r2.test/cover-e1`）
- 何も変えずに保存すると `onSave(input, { kind: "saved" }, null)`（ほかの版に画像がないのでチェックは出ない）
- 「画像なし」で保存すると `updateEdition("e1", input, { kind: "set", imageKey: null }, null)`
- ファイルを選ぶと「元の画像に戻す」が出て、押すと今の画像に戻る
- ほかの版（購入予定にだけある版も数える）に画像があり、この版にも画像があると「作品の代表画像にする」が出る。この版が代表ならチェックが入っている。外して保存すると `makeCover` が false
- 「画像なし」にすると「作品の代表画像にする」は消え、`makeCover` は null
- 中継役がないと、画像の欄に `NO_RELAY` が出て押せない
- 既存の「版を直すと updateEdition を呼ぶ」は引数が増えた分だけ直す

`otherEditionHasImage` は、作品の版（`work.editions` すべて。購入予定にだけある版も含む）のうちこの版以外に `imageKey` があるか。`isCover` は `work.coverImageKey != null && work.coverImageKey === edition.imageKey`。

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/routes/WorkPage.test.tsx src/routes/detail/EditionDialog.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

チェックを出す条件は `image.otherEditionHasImage && 保存後に画像がある（draft が saved か ImageSource）`。出していないときは `makeCover` を null で渡す。`WorkPage` の mutation は `saveEditionEdit({ api, relay }, …, edition.imageKey ?? null, makeCover)`。

- [ ] **Step 4: テストが通るのを確かめる**

Run: `bun run test --run src/routes/WorkPage.test.tsx src/routes/detail/EditionDialog.test.tsx`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/routes/detail/EditionDialog.tsx src/routes/detail/EditionDialog.test.tsx src/routes/WorkPage.tsx src/routes/WorkPage.test.tsx
git commit -m "feat(detail): replace an edition's package image and choose the work cover"
```

### Task 7: ゲーム機の1台の写真と、機種の情報の画像

**Files:**
- Modify: `src/routes/detail/UnitDialog.tsx`
- Modify: `src/routes/detail/ConsoleModelDialog.tsx`
- Modify: `src/routes/ConsolePage.tsx`
- Test: `src/routes/ConsolePage.test.tsx`

**Interfaces:**
- Consumes: Task 3 の部品の引数、Task 4 の `saveUnitEdit`・`saveConsoleModelEdit`
- Produces：`UnitDialog` の編集のときの引数は `CopyDialog` と同じ形（`photos`・`photoUrls`・`canUpload`・`onSave(input, edit)`）。`ConsoleModelDialog` に `image: { savedKey: string | null; savedUrl: string | undefined }`・`canUpload`、`onSave(input, cover: CoverDraft)`

- [ ] **Step 1: テストを書く（`ConsolePage.test.tsx`）**

- 1台の編集で、写真を1枚外して1枚足すと `updateConsoleUnit("u1", input, { removeIds: ["ph1"], addKeys: ["key"] })`
- 中継役がないと写真の欄が押せない。「もう1台追加」には写真の欄が出ない
- 機種の情報を直すで、今の画像が出て、「画像なし」で保存すると `updateConsoleModel("m1", input, { kind: "set", imageKey: null })`。変えずに保存すると `{ kind: "keep" }`
- 既存の「編集は今の値を入れて開き…」「機種の情報を直すと…」は引数が増えた分だけ直す

- [ ] **Step 2: テストが落ちるのを確かめる**

Run: `bun run test --run src/routes/ConsolePage.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

- [ ] **Step 4: テストが通るのを確かめる**

Run: `bun run test --run src/routes/ConsolePage.test.tsx`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/routes/detail/UnitDialog.tsx src/routes/detail/ConsoleModelDialog.tsx src/routes/ConsolePage.tsx src/routes/ConsolePage.test.tsx
git commit -m "feat(detail): edit console unit photos and console model images"
```

### Task 8: 仕上げ

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-game-collection-design.md`

- [ ] **Step 1: 設計書に1行足す**

「P4（登録）の計画で確定したこと」の「詳細画面からの画像の差し替えと写真の追加・削除は後の段階で作る」の後に「（イシュー #31 で作った。`2026-12-08-game-collection-image-editing-design.md`）」を足す。

- [ ] **Step 2: すべての確認を通す**

Run: `bun run lint && bun run typecheck && bun run format:check && bun run test --run && bun run --cwd relay test --run && bun run test:integration && mise exec -- supabase test db`
Expected: すべて PASS

- [ ] **Step 3: 前からある別の問題をイシューに上げる**

`gh issue create` で、「版の付け替え（`move_edition`）や、最後の1本の削除で版が消えたとき、作品の代表画像が消えた（移った）版の画像を指したまま残る」を上げる。本文は公開リポジトリ向けに、このリポジトリの中の話だけを書く。

- [ ] **Step 4: 手元の Codex でレビューし、指摘を1件ずつ判断する**

Run: `codex review --base main`
直すものは直してテストを走らせ直してからコミット。直さないものは、プルリクエストの説明の「Codexの指摘で直さなかったもの」に要約と理由を書く

- [ ] **Step 5: Claude の最終レビュー（superpowers:requesting-code-review）を受けて直す**

- [ ] **Step 6: ブランチをプッシュして CI が通るのを確かめ、プルリクエストを作る**

superpowers:finishing-a-development-branch で「プッシュしてプルリクエストを作る」。本文に `Closes #31`、「登録画面の部品に足したもの」（`PhotoPicker`・`CoverPicker` の任意の引数）、新しい関数、Codex の指摘で直さなかったものを書く。Codex の自動レビューに1件ずつ対応し、`gh pr view <番号> --json mergeable` でコンフリクトを確かめる。マージは持ち主の依頼を待つ
