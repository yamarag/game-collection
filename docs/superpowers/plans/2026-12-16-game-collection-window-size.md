# PC版のウィンドウの大きさ（イシュー #19）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PC版を 1280×800 で画面の真ん中に開き、960×600 より小さくせず、次からは前回の位置と大きさで開く。

**Architecture:** 最初の大きさと位置は `tauri.conf.json` の設定だけで決める。記憶は公式の `tauri-plugin-window-state` に任せ、復元の後に画面へ収める処理だけを `src-tauri/src/window_state.rs` に足す。

**Tech Stack:** Tauri 2.13、`tauri-plugin-window-state` 2.5.0、WebdriverIO。

**Spec:** `docs/superpowers/specs/2026-12-16-game-collection-window-size-design.md`

## Global Constraints

- このプルリクエストはイシュー #19 だけ。画面の中の見た目（#20〜#22）と、#93・#78・#77 には触らない
- 増やす依存は `tauri-plugin-window-state` 2.5.0 だけ。Rust のバージョン（`mise.toml`）は上げない
- 覚えるのは位置・大きさ・最大化だけ。E2E のテスト用のビルド（feature `webdriver`）には入れない
- ほかの worktree の E2E と重ならないよう、`E2E_WEB_PORT`・`E2E_RELAY_PORT` を変えて走らせる
- コミットの前に `git config user.email` が `4836069+yamarag@users.noreply.github.com` であることを確かめる

## Review Focus

- 大きい外部画面で使って外した後に開く：今の画面に収まる（Task 2 の単体と、Mac の実機）
- メインの画面の左や上にある外部画面（負の座標）：前回の位置のまま開く（Task 2 の単体と、Mac の実機）
- 画面の端にそろえて閉じた Windows のウィンドウ（見えない枠が 7px はみ出す）：ずらさない（Task 2 の単体）
- 最大化したまま閉じた：最大化で開く（Mac の実機）
- 実行環境の画面が 1280×800 より小さい（GitHub の Windows の実行環境など）：E2E は画面に収まる大きさを期待する（Task 1）

---

### Task 1: 最初の大きさ・最小の大きさ・真ん中

**Files:**

- Test: `e2e/desktop/specs/window.e2e.ts`
- Modify: `src-tauri/tauri.conf.json`

- [ ] **Step 1:** E2E を書く。中身の幅が `min(1280, screen.availWidth)`、高さが `min(800, screen.availHeight)` 以下で、タイトルバーの上限 48px を引いた値以上
- [ ] **Step 2:** `mise exec -- bun run e2e:desktop:build && mise exec -- bunx wdio run e2e/desktop/wdio.conf.ts --spec e2e/desktop/specs/window.e2e.ts` で、`Expected: 1280 / Received: 800` で落ちるのを見る
- [ ] **Step 3:** `width` 1280、`height` 800、`minWidth` 960、`minHeight` 600、`center` true、`preventOverflow` true にする
- [ ] **Step 4:** もう一度ビルドして通るのを見る。コミットする

### Task 2: 前回の位置と大きさを覚え、画面に収める

**Files:**

- Create: `src-tauri/src/window_state.rs`
- Modify: `src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`（`cargo add tauri-plugin-window-state@2.5.0`）、`DESIGN.md`

**Interfaces:**

- `pub fn plugin<R: Runtime>() -> TauriPlugin<R>`：`StateFlags::POSITION | SIZE | MAXIMIZED`
- `pub fn fit_to_screen<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()>`：`lib.rs` の `setup` で `main` に呼ぶ。最大化なら何もしない
- `fn fit(window: Rect, area: Rect, slack: i32) -> Option<Rect>`：収め直すときだけ新しい位置と大きさを返す。`Rect { x: i32, y: i32, width: i32, height: i32 }`（物理ピクセル）

- [ ] **Step 1:** `fit` の単体テストを書く（作業領域は 0,60 2048×1220 など）：収まる → `None`、右下にはみ出す → ずらす、幅も高さも大きい → 作業領域と同じ、負の座標の画面の中 → `None`、はみ出しが `slack` 以下 → `None`
- [ ] **Step 2:** `cargo test --manifest-path src-tauri/Cargo.toml` で落ちるのを見る
- [ ] **Step 3:** 実装し、通るのを見る。`cargo clippy`・`cargo fmt` も通す（feature `webdriver` ありでも）
- [ ] **Step 4:** Mac の実機で、E2E 用の識別子のビルド（`webdriver` なし）を使い、初回・外部画面・外した画面・最大化・最小の大きさを確かめる
- [ ] **Step 5:** `DESIGN.md` に PC版のウィンドウの決まりを足し、コミットする

### Task 3: 仕上げ

- [ ] **Step 1:** 単体・結合・中継役・Rust・lint・typecheck・format と、PC版の E2E の全部を走らせる
- [ ] **Step 2:** `codex review --base main`。指摘は1件ずつ直すか判断する
- [ ] **Step 3:** Claude の最終レビュー
- [ ] **Step 4:** プッシュしてプルリクエストを作る（`Closes #19`）。CI と Codex の自動レビューに対応し、コンフリクトがないかを確かめる
- [ ] **Step 5:** #91 に、Windows で確かめること（大きさ、真ん中、記憶、最小の大きさ、画面の端）を書き足す
