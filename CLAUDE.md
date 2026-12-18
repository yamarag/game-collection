# game-collection：AIエージェント向けの案内

手持ちのゲームソフトとゲーム機を管理するアプリ。画面はVite＋React（Tailwind、shadcn/ui）、デスクトップはTauri v2（`src-tauri/`）、中継役はCloudflare WorkersのHono（`relay/`）、データはSupabase（`supabase/`）。利用者は持ち主1人だけ。公開リポジトリなので、接続情報や秘密情報は入れない。

## 先に読むもの

- 設計書：`docs/superpowers/specs/`。実装計画：`docs/superpowers/plans/`。中身の正本は設計書
- 画面を作るときは `DESIGN.md` も読む
- 設計書にない判断は、勝手に進めず、人に相談してから決める

## ツールとパッケージ

- Node.js・Bun・Rust・Supabase CLI・gitleaksのバージョンは `mise.toml` と `mise.lock` で管理する。勝手に上げない。上げるときは相談して `mise upgrade`
- パッケージ管理はBun（`bun install`、`bun run <script>`、`bunx`）。ロックファイルは `bun.lock` だけ。npm・pnpm・yarnは使わない
- 手元で動かすスクリプト（`scripts/*.ts`）はBunでそのまま実行する

## worktree

新しいworktreeを作ったら、最初に `scripts/setup-worktree.sh` を実行する。メインのworktreeから `.env.local` と `relay/.dev.vars` を（なければ）コピーし、`mise trust`、`mise install`、`mise exec -- bun install` を行う。

## テスト

先にテストを書き、落ちるのを確かめてから実装する。テストは必ず `bun run test` で走らせる。`bun test` はBun内蔵の別のテストランナーが動くので使わない。

| 種類                         | コマンド                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 単体（画面・スクリプト）     | `bun run test --run`                                                                                                            |
| 結合（手元のSupabaseに接続） | `bun run test:integration`                                                                                                      |
| データベース（pgTAP）        | `supabase test db`                                                                                                              |
| 中継役                       | `bun run --cwd relay test --run`                                                                                                |
| Rust                         | `cargo test --manifest-path src-tauri/Cargo.toml`（先に `bun run build` で `dist/` を作る）。`cargo clippy`・`cargo fmt` も通す |

ほかに `bun run lint`、`bun run typecheck`、`bun run format` がある。

画面のテストのルーターは `src/test/TestRouter.tsx` を使う。アプリと同じ、遷移を使わない設定で描く（`MemoryRouter` などを直接使うと ESLint で止まる。イシュー #16）。

### E2E

| 種類                       | コマンド                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Web版（Playwright）        | `mise exec -- bun run e2e:web`（初回は `mise exec -- bunx playwright install chromium webkit`）                               |
| PC版（WebdriverIO＋Tauri） | `mise exec -- bun run e2e:desktop:build && mise exec -- bun run e2e:desktop`（Linux で画面がなければ `xvfb-run -a` を付ける） |

- 手元の Supabase を起動しておく。`.env.local` は読まず、`supabase status` の URL とキーを使う（手元でなければ止まる）
- アカウントは実行ごとに `test-e2e-<uuid>@example.com` を作って見本データを入れ、終わったらそのアカウントだけを消す。`supabase db reset` はしないので、データの面では、ほかの worktree のテストと同時に走らせてよい（ポートは下のとおり）
- 強制終了などで残ったアカウントは、E2E の始めに自動で消す（手でも `mise exec -- bun run e2e:cleanup`）。消すのは、メールが `test-e2e-<uuid>@example.com` の形にそのまま一致し、作るときの印（`app_metadata.e2e`）があり、作られてから24時間たったものだけ。手元の Supabase でなければ何もしない。E2E のアカウントを作るときは、必ず `e2e/support/account.ts` の `createTestAccount` を使う
- 中継役は偽物（`e2e/support/fake-relay.ts`）を立てる。取得元や本物の中継役には通信しない。Web版は手元以外への通信があるとテストを落とす
- カメラは使えないので、`e2e/web/camera.ts` で `getUserMedia` と `BarcodeDetector` を差し替え、「読み取れた」JAN を渡す
- ポートは画面 4173・偽の中継役 8788 で決まっているので、ほかの worktree の E2E と同時には走らない。同時に走らせるときは `E2E_WEB_PORT`・`E2E_RELAY_PORT` で変える。PC版は偽の中継役の URL をビルドに埋め込むので、ビルドと実行で同じ `E2E_RELAY_PORT` にする
- 流れを足すときは、Web版は `e2e/web/<流れ>.spec.ts`、PC版は `e2e/desktop/specs/<流れ>.e2e.ts` を足す。アカウントは worker ごとに作り、ファイルをまたいで使い回すので、データを変えるファイルは `test.use({ accountGroup: "<ファイル名>" })` で別のアカウントにする。同じファイルの中で前のテストの結果を前提にするなら `test.describe.configure({ mode: "serial" })` を付ける
- PC版の WebDriver の仕組み（`tauri-plugin-wdio-webdriver`）は Cargo の feature `webdriver` を付けたテスト用のビルドにだけ入る（リリースのビルドで付けると `compile_error!` で止まる）。テスト用のビルドはアプリの識別子を `io.github.yamarag.game-collection.e2e` に変えて持ち主の PC版とデータを分け、画面は `dist-e2e-desktop/` に出す。アプリは `src-tauri/target/debug/` にでき、`tauri dev` などと同じ場所なので、PC版の E2E の前には必ず `e2e:desktop:build` を走らせる

## Supabase

- 手元のSupabaseは、メインのチェックアウトで起動したものを、すべてのworktreeで共有する（コンテナは `project_id` ごと。ここでは `game-collection`）。worktreeごとに起動しない
- 注意：共有しているので、どのworktreeから `supabase db reset` やマイグレーションを実行しても、すべてのworktreeのスキーマが変わり、手元のアカウントも消える。実行後は `bun run user:create` でアカウントを作り直す
- 設定ファイルはSupabase CLI 3.5.0の `supabase/config.jsonc`（`config.toml` ではない）。新規登録は `auth.enable_signup = false` で無効にしている
- 行レベルセキュリティはすべての表で有効。`owner_id = auth.uid()` の行だけ読み書きできる

## 中継役（`relay/`）

- API の形（P4 以降が使う）は `docs/superpowers/plans/2026-12-03-game-collection-p3-relay.md` の「Interfaces」と `relay/src/api-types.ts`。形を変えるときは両方を直す
- 各機能は依存（`fetch`、R2、時計）を引数で受け取る。テストは偽の `fetch` と miniflare の R2 を渡し、外部へは通信しない（`relay/vitest.config.ts` で外部への通信を例外にしている）
- `relay/src/auth.ts`、`relay/src/backup/` の `crypto.ts`・`tables.ts`・`retention.ts`・`supabase-rest.ts`、`relay/src/images/references.ts` は、結合テストと戻しのスクリプトから Node/Bun でも読み込むので、Workers 専用の型や API を使わない
- テスト用の鍵などの値は、gitleaks に引っかからないよう `test-...` のような明らかな偽物にする

## 秘密情報

- 秘密情報はコミットしない。`.env.local`、`.env.*.local`、`relay/.dev.vars` は `.gitignore` に入れてある。ひな形は `.env.example`
- 画面側（`VITE_` で始まる変数）に置いてよいのは `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、`VITE_RELAY_URL`（中継役の URL。秘密ではない）だけ。`SUPABASE_SECRET_KEY` や取得元のキーは画面側に入れない
- 持ち主のパスワードを代わりに入力しない

## git

- コミットの前に `git config user.email` が公開用アドレス（`4836069+yamarag@users.noreply.github.com`）であることを確かめる。違えば直す
- GitHubのWeb画面での操作（ファイル編集、プルリクエストのマージボタン）はしない。Web画面での操作はアカウント本来のアドレスで記録され、公開リポジトリに残るため
- mainへ直接コミットしない。mainへは、持ち主の「マージ依頼」を受けて、手元でプルリクエストのブランチをマージしてプッシュする（下の「プルリクエストとCodexのレビュー」）
- コミットの前に、gitのフック（`.githooks/pre-commit`）がgitleaksでステージした変更に秘密情報がないか調べる。見つかったらコミットは止まる。`--no-verify` で飛ばさない。フックは `bun install`（または `scripts/setup-worktree.sh`）で `core.hooksPath` に登録され、すべてのworktreeで効く

## プルリクエストとCodexのレビュー

プルリクエストを作ると、Codex（ChatGPTのコードレビュー）が自動で1回レビューする。レビューの観点は `AGENTS.md` にある。

- 途中でプルリクエストを作らない（下書きも作らない）。途中のCIの確認は、ブランチをプッシュして `gh run watch` などで見る（CIは `push` でも動く）。実装計画にも、途中でプルリクエストを作る手順を入れない
- 作業が終わったら、superpowersの finishing-a-development-branch では「プッシュしてプルリクエストを作る」を選ぶ（「手元でマージする」は選ばない。プルリクエストができず、自動レビューが走らないため）。マージは、プルリクエストを作った後の「マージ依頼」で行う
- マージ依頼（2026-12-02に決定）
  - CIが通り、Codexの指摘への対応が済んだら、持ち主がマージしてよいかを判断し、このリポジトリのセッションに「マージして」と依頼する
  - 依頼を受けたら、`git config user.email` が公開用アドレスであることを確かめてから、手元で main にマージ（`git merge --no-ff <ブランチ>`）してプッシュする。プルリクエストの中身が main に入ると、GitHubがそのプルリクエストを自動で「マージ済み」にする
  - プッシュしてプルリクエストが「マージ済み」になったのを確かめたら、リモートの作業ブランチが残っていれば消す。リポジトリの「Automatically delete head branches」は手元でマージした場合も効くので、ふつうはすでに消えている。エラーを出さないよう、残っているときだけ消す：`if git ls-remote --exit-code --heads origin <ブランチ> >/dev/null; then git push origin --delete <ブランチ>; fi`。すでに消えていたことは、持ち主に報告しない
  - 依頼がないうちはマージしない。CIが通った、レビューが済んだ、などを理由に自分の判断でマージしない
- 手元のCodex CLIでmainとの差分をレビューする（`codex review --base main`）。計画が複数のフェーズに分かれているときはフェーズの区切りで、どの計画でもClaudeの最終レビューの前に1回行う（最終レビューの後には入れない）。実装計画にも、この手順を入れる
  - 指摘は1件ずつ、直すかどうかを判断する
  - 直すもの：直して、手元のテストを走らせ直してからコミットする
  - 直さないもの：プルリクエストの説明の「Codexの指摘で直さなかったもの」に、指摘の要約と理由を書く
- プルリクエストでのCodexの指摘も、1件ずつ判断する
  - 直すもの：直して、手元のテストを走らせ直し、コミット・プッシュする。そのコメントに、直したことと該当のコミットを返信する
  - 直さないもの：そのコメントに理由を返信する。説明の「Codexの指摘で直さなかったもの」にすでにある指摘なら、そこを示す
  - 大きく直したときや、アクセス制御などの大事なところを直したときだけ、`@codex review` で1回だけ頼み直す
- プルリクエストを作ったら、報告を終える前に次を済ませる。「結果が出たら対応します」で報告を終えない
  - Codex の自動レビューが終わる（数分）のを待ち、上のとおり指摘に1件ずつ対応する。前に「直さない」とした理由が、その後の変化（別のプルリクエストが main に入った など）で成り立たなくなっていないかも見直す
  - main とのコンフリクトがないかを確かめ（`gh pr view <番号> --json mergeable`）、あれば main を取り込んで解消し、テストと CI を通し直す

## CI の結果

- プッシュしたら、そのプッシュで動いた CI が終わるのを待って結果を見る
- 失敗していたら、ログから原因を調べて直し、もう一度プッシュして通るまで続ける。失敗を伝えるだけで終わらせたり、失敗したまま次の作業に進んだりしない
- GitHub 側の障害や、持ち主の設定が要るものなど、自分では直せない原因のときは、そう伝えて判断を仰ぐ

## 頼まれたこと以外に必要なことが見つかったとき

- それがないと今のプルリクエストが完成しない（目的を果たせない、CI が通らない など）なら、そのプルリクエストに含める
- そうでないもの（新しく考える必要が出てきたこと、別の改善、後回しにする不具合など）は含めず、このリポジトリのイシューに上げて、持ち主にイシューを作ったことを伝える
- 持ち主に頼む作業（本物のキーでの確認、手作業の設定 など）も、最後の報告に書くだけにせずイシューにして、報告ではそのイシューを示す
- 既存のイシューに書き足す前に、そのイシューが開いているか、直すプルリクエストがあるかを確かめる。直すプルリクエストがあれば、その変更が今の件を扱っているか、自分のブランチにその修正が入っているか（main を取り込んで走らせ直す）を確かめる。扱われていれば書き足さない。扱われていなければ、閉じたイシューには書き足さず、新しいイシューを作る（閉じた後の書き足しは誰も対応しないため）

## `.claude/` のフック

`.claude/settings.json` に登録したフック（TypeScript。mise の Bun で実行するので、PATH に bun がなくても動く）が次を行う。

- `guard.ts`（編集・実行の前）：次を止める
  - `.env.local`、`.env.*.local`、`.dev.vars` の編集。接続情報は人が管理する
  - `bun.lock`、`mise.lock` の編集。ロックファイルはBunとmiseのコマンドで更新する
  - `bun test` の実行。`bun run test` を使う
- `format.ts`（編集・書き込みの後）：`.ts`、`.tsx`、`.css`、`.json`、`.md` のファイルをPrettierで整える。失敗しても止まらない
