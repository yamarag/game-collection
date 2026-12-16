# 取得元の商品名の版の目印を版の名前に生かす 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `【初回限定版】` などの版の目印を、登録・購入予定・CSV の取り込みで、作品名ではなく版の名前に入れる（イシュー #77）。

**Architecture:** 中継役は版の目印の括弧だけを `title` に残す（API の形は変えない）。画面側の `splitProductTitle` が作品名と版の名前に分け、3つの経路が使う。取り込みの計画は、版の名前も見て同じ版・同じ作品を決める。

**Tech Stack:** TypeScript、React、Vitest、Hono（中継役）

**Spec:** `docs/superpowers/specs/2026-12-16-game-collection-edition-name-design.md`

## Global Constraints

- テストは `bun run test --run`（画面）と `bun run --cwd relay test --run`（中継役）。`bun test` は使わない。取得元の本物には通信しない
- `supabase db reset` はしない。マイグレーションは足さない
- `cleanWorkTitle` と、#42・#51 の今のテストは変えない
- 版の語の一覧は `relay/src/sources/editions.ts` の1か所だけ
- プルリクエストは #77 だけ。途中でプルリクエストを作らない

## Review Focus

1. 機種と版が同じ括弧にある（`【PS5 通常版】` `【限定版/Switch】`）：版の名前は機種なしの `通常版`・`限定版` → Task 1
2. 版の目印だけの商品名（`【限定版】`）：作品名が空にならない → Task 2
3. 機種の語と版の目印の順が逆（`星降る丘 -Switch【限定版】`）：どちらも除かれる → Task 2
4. 前の行の登録に失敗した後の「もう一度登録」：後の行も同じ作品に入る → Task 5
5. 似た作品が3件を超えるとき：同じ作品が候補から漏れない → Task 4

---

### Task 1: 版の語の一覧と、中継役が残す目印

**Files:** Create `relay/src/sources/editions.ts`。Modify `relay/src/sources/normalize.ts`、`relay/src/api-types.ts`（`title` の説明）。Test `relay/test/normalize.test.ts`、`relay/test/sources.test.ts`

**Produces:**

- `editions.ts`：`EDITION_WORDS: readonly string[]`（設計書の一覧。`・` や `'` の表記ゆれを含む。長い順）
- `normalize.ts`：`editionLabel(text: string): string | null`（括弧の中身が版の目印なら、機種の語を除いた版の名前。機種だけ・形態だけ・目印でないものは null）

- [ ] テスト：`editionLabel` が 初回限定版→同じ、`PS5 通常版`→`通常版`、`限定版/Switch`→`限定版`、`Switch通常版`→`通常版`、`PlayStation the Best`→同じ、`Nintendo Switch 2 Edition`→同じ、`北米版`→同じ。`Switch版`・`PS4/PS5版`・`PC版`・`ダウンロード版`・`DL版`・`パッケージ版`・`特典付き`・`版権元公認` は null
- [ ] テスト：`cleanProductTitle("【送料無料】【初回限定版】星降る丘 -Switch")` が `【初回限定版】星降る丘 -Switch`。`[限定版]`・`《限定版》` は `【限定版】` になる。`【初回限定版 特典付き】` は `【初回限定版】`。`【特典付き】星降る丘【Switch版】` は `星降る丘`
- [ ] テスト：楽天・Yahoo! の偽の応答で、`title` に目印が残り `rawTitle` は元のまま
- [ ] 落ちるのを確かめ、実装し、通す。コミット

### Task 2: 作品名と版の名前に分ける関数

**Files:** Modify `src/register/matching.ts`。Test `src/register/matching.test.ts`

**Consumes:** `EDITION_WORDS`、`editionLabel`

**Produces:**

- `type SplitTitle = { title: string; editionName: string | null }`
- `splitEdition(title: string): SplitTitle`：版の目印だけを分ける（CSV の内容で登録する行が使う）
- `splitProductTitle(title: string): SplitTitle`：版の目印を分け、`cleanWorkTitle` をかける
- `editionKey(name: string | null): string`：比べるための形。`通常版` と null は空文字
- `workKey(title: string): string`：`splitProductTitle(title).title` の、かな・全角半角・空白をそろえた形。括弧の中は残す
- `titleKey` は `EDITION_WORDS` を使う

- [ ] テスト：設計書の表の各行。`星降る丘 限定版 -Switch`、`星降る丘 -Switch【限定版】`、`星降る丘 for Nintendo Switch 通常版`、`Star: Deluxe Edition`→`Star`、`サルの冒険 PlayStation the Best -PS2`、目印が2つ、同じ目印が2つ、`【限定版】` だけ、`限定版の秘密`（語の後ろが続く）と `Limited Editions` は変えない
- [ ] テスト：上のすべてで `titleKey(商品名) === titleKey(作品名)`、`EDITION_WORDS` のすべての語で `splitProductTitle("星降る丘 " + 語)` が作品名 `星降る丘`・版の名前が語になる
- [ ] テスト：`workKey` は `（赤）` と `（緑）` を区別し、`ホシフル` と `ほしふる` を同じにする
- [ ] 落ちるのを確かめ、実装し、通す（#42・#51 のテストも）。コミット

### Task 3: 登録と購入予定の画面

**Files:** Modify `src/routes/register/FormStep.tsx`、`WishFormStep.tsx`。Test それぞれの `.test.tsx`

**Consumes:** `splitProductTitle`

- [ ] テスト（両方の画面）：候補 `【初回限定版】星降る丘 -Switch` で「タイトル」は `星降る丘`、「版の名前」は `初回限定版`。保存に渡る `title`・`edition.editionName` も同じ
- [ ] テスト（両方の画面）：通常版（JAN は別）を持っていると「「星降る丘」の別の版として追加」が出て、選んで保存すると `target.kind` が `work` で `editionName` は `初回限定版`
- [ ] 落ちるのを確かめ、`title` と `editionName` の初期値を `splitProductTitle(candidate.title)` から作り、通す。コミット

### Task 4: 取り込みの分類と計画

**Files:** Modify `src/import/lookup.ts`、`src/import/plan.ts`。Test `lookup.test.ts`、`plan.test.ts`

**Consumes:** Task 2 の関数

**Produces:**

- `ResolvedRow.editionName: string | null`
- `RowDecision.workId: string | null`：null は自動（同じ作品があればその別の版、なければ新しい作品）。`NEW_WORK = "new"` は新しい作品にすると選んだ
- `RegisterTarget` に `{ kind: "rowWork"; rowNumber: number }`（前の行が作る作品の別の版）
- `PlannedRow.sameWorkRow: number | null`（`rowWork` にできる前の行）。登録済みの同じ作品は `similarWorks` の先頭

- [ ] テスト（`classifyLookup`）：CSV 限定版・候補が通常版1件→`multiple`。CSV 限定版・候補が通常版と限定版→限定版で `found`。CSV 限定版・候補に目印なし1件→`found`。JAN で探した行は食い違っても `found`
- [ ] テスト（`resolveRow`）：候補の版の名前が先、なければ CSV。`csv` を選ぶと `星降る丘 限定版 -Switch` は `星降る丘 -Switch` と `限定版`
- [ ] テスト（`isSameEdition`）：JAN なしで 通常版と限定版は別、通常版と空は同じ、JAN が同じなら名前が違っても同じ
- [ ] テスト（`planImport`）：JAN ありとなしの両方で、通常版の行の後の限定版の行が `rowWork`。登録済みの通常版があれば `work`（似た作品が4件以上あっても）。`workId: NEW_WORK` なら `new`。`（赤）` と `（緑）`、機種違いは `new`。「1回だけ求める」の今のテストも通る
- [ ] 落ちるのを確かめ、実装し、通す。コミット

### Task 5: 取り込みの登録と確認の画面

**Files:** Modify `src/import/register.ts`、`src/routes/import/ReviewStep.tsx`。Test `register.test.ts`、`src/routes/ImportPage.test.tsx`

**Consumes:** Task 4 の型

**Produces:** `RowProgress.workId: string | null`（登録した版の作品）

- [ ] テスト（`registerPlan`）：`rowWork` の行は、前の行で作った作品の ID で `kind: "work"` として、`editionName` を付けて登録する。前の行が失敗したら「2行目が登録できなかったため登録できません」。やり直すと両方が同じ作品に入る
- [ ] テスト（`ImportPage`）：CSV に `星降る丘,星降る丘 限定版`。確認の表に版の名前と「2行目の作品の別の版」が出て、登録すると作品1つに版2つ。「新しい作品」に変えると `kind: "new"`
- [ ] 落ちるのを確かめ、実装し、通す。コミット

### Task 6: 文書と全体の確認

**Files:** Modify `docs/superpowers/specs/2026-11-30-game-collection-design.md`（P6 の決めごと）、`docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md`（`title` の説明と `cleanProductTitle` の決まり）

- [ ] 文書を直す
- [ ] `bun run lint`、`typecheck`、`format` の確認、画面と中継役の単体テスト、結合テスト、Web版の E2E を通す
- [ ] `codex review --base main` を走らせ、指摘を1件ずつ判断する
- [ ] 最終レビュー。機種違いの自動のまとめをイシューにする。プッシュしてプルリクエストを作り（`Closes #77`）、CI と Codex の指摘に対応する
