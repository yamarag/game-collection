# CSV の取り込みで、機種が違う同じ作品を1つにまとめる 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 取り込みで、作品名が同じなら機種が違っても初期値で同じ作品の別の版にし、その行を見直せるようにする（イシュー #101）。

**Architecture:** `SameWorkIndex` が、同じ機種の相手と別の機種の相手を分けて返す。`planImport` が設計書の順で登録先の初期値を決め、別の機種の相手を `crossPlatform` に入れる。確認の画面は `crossPlatform` からタブと説明を出す。登録の処理（`register.ts`）は変えない。

**Tech Stack:** TypeScript、React、Vitest

**Spec:** `docs/superpowers/specs/2026-12-16-game-collection-import-cross-platform-design.md`

## Global Constraints

- テストは `bun run test --run`。`bun test` は使わない。取得元の本物には通信しない
- `supabase db reset` はしない。マイグレーションは足さない
- 「同じ名前」は `workKey` で決める。`src/register/matching.ts` は変えない
- プルリクエストは #101 だけ。途中でプルリクエストを作らない

## Review Focus

1. DS 版を「新しい作品」に変えた後の DS 限定版：DS 版の作品に付く → Task 1
2. 登録済みの作品に別の機種の版が2つある（1つの作品に Wii と DS）：1つの作品と数え、まとめる → Task 1
3. 登録済みの作品と、ファイルの中の同じ機種の行の両方がある：同じ機種の行が先 → Task 1
4. 「新しい作品」に変えた行が、タブから消えない → Task 2
5. 最初の行を飛ばした・登録に失敗した：後の行が作品を作る／理由を出す → Task 1 と、今の `register.test.ts`

---

### Task 1: 登録先の初期値

**Files:** Modify `src/import/plan.ts`、`src/import/register.test.ts`（型の項目を足すだけ）。Test `src/import/plan.test.ts`

**Produces:**

- `PlannedRow.crossPlatform: { title: string; platformIds: string[] }[]`：同じ名前で機種の違う相手の作品。相手が初期値の決め手にならない行（設計書の 1・2 で決まる行など）は空
- `PlannedRow.sameWorkRow`：設計書の 2 か 4 の行。`similarWorks`：同じ名前の登録済みの作品（同じ機種 → 別の機種）を先頭に出す

- [ ] テスト：ファイルの中の 3 機種（Switch・PS4・Steam）が、どれも最初の行の `rowWork`。候補の JAN が違っても同じ。`crossPlatform` は `[{ title: "星降る丘", platformIds: ["sw"] }]`
- [ ] テスト：登録済みの PS4 版があれば `work`。1つの作品に2機種あっても `work` で、`platformIds` は2つ
- [ ] テスト：`NEW_WORK` に変えると `new` で、`crossPlatform` は残る。その後の同じ機種の限定版は、その行の `rowWork`（`crossPlatform` は空）
- [ ] テスト：同じ名前の PS4 と Steam の作品が別々に登録済みなら `new`、`similarWorks` に両方、`crossPlatform` も2つ。片方を選ぶと `work`
- [ ] テスト：登録済みの PS4 版があり、ファイルに Switch の通常版と限定版：通常版は `work`、限定版は通常版の行の `rowWork`
- [ ] テスト：最初の行を飛ばすと、別の機種の後の行が `new`。名前が違う（`星降る丘` と `星降る丘2`、`（赤）` と `（緑）`）ならまとめない
- [ ] 今のテスト「機種が違う版と、括弧の中が違う作品はまとめない」を、PS4 の（赤）は 2 行目の `rowWork` に直す
- [ ] 落ちるのを確かめ、実装し、通す。コミット

### Task 2: 確認の画面

**Files:** Modify `src/routes/import/ReviewStep.tsx`。Test `src/routes/ImportPage.test.tsx`

**Consumes:** `PlannedRow.crossPlatform`

- [ ] テスト：DS と 3DS の同じ名前の行を取り込むと、1つの作品の2つの版として登録する（`registerSoftware` の2回目が `{ kind: "work", workId: "w1" }`）
- [ ] テスト：タブ「機種違い」の件数が1で、押すとその行だけ。登録先の下に `機種違い：DS「星降る丘」`。「新しい作品」に変えてもタブに残り、登録は `new` になる
- [ ] テスト：登録済みの DS 版があれば `「星降る丘」の別の版` が初期値で、説明も出る
- [ ] 落ちるのを確かめ、実装し、通す。コミット

### Task 3: 仕上げ

- [ ] `bun run lint`・`typecheck`・`format`・`test --run`・`test:integration`、Web版の E2E
- [ ] `codex review --base main` の指摘を1件ずつ判断する。その後、Claude の最終レビュー
- [ ] プッシュしてプルリクエスト（`Closes #101`）を作り、CI と Codex の自動レビューに対応する。マージはしない
