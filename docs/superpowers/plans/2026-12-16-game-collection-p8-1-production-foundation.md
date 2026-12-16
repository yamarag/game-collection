# ゲーム管理アプリ P8-1（本番の土台）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** main に入れると、データベースの変更と中継役が「確認用 → 持ち主の承認 → 本番」の順に出るようにする。確認用のデータベースは、選んだブランチの状態に手で作り直せるようにする。

**Architecture:** 判断（接続先の確かめ、履歴の照合、承認が要るか、公開の後の確かめ）は `scripts/deploy/` の TypeScript に置き、単体テストで固める。GitHub Actions は、環境の Secrets を必要なステップだけに渡して、そのスクリプトを順に呼ぶ。データベースへの反映と中継役の公開は、再利用できる形（`workflow_call`）の2つのワークフローに分け、`deploy.yml` が確認用と本番で2回ずつ呼ぶ。

**Tech Stack:** GitHub Actions、Supabase CLI 3.5.0（`mise.toml` の版のまま）、wrangler 4.170.0（`bun.lock` の版のまま）、Bun、Vitest、pgTAP。新しいパッケージは足さない。

**Spec:** `docs/superpowers/specs/2026-11-30-game-collection-design.md` の「開発・テスト・配布・更新」「P8-0（配布の分け方と準備）で確定したこと」「P8-1（本番の土台）の計画で確定したこと」。順番と持ち主の準備は `2026-11-30-game-collection-roadmap.md`。

**入れないもの:** Web版の公開と Vercel（P8-2）、PC版のリリースとリリース時の E2E（P8-3）、共通リポジトリへの移動（P8-2・P8-3 の後）。

## 計画を書くときに決めたこと（2026-12-16、持ち主が選択）

1. **本番と確認用のデータベースに目印を付ける**。処理は毎回それを読み、合わなければ（目印がないときも）何もせず止まる。付けるのは #83 で持ち主が行う
2. **確認用が main とずれていたら、公開を止める**。自動では作り直さない。持ち主が Actions で作り直しを実行してから、止まった公開をやり直す
3. **公開は、そのコミットの main の CI が通ってから始める**

実装の進め方も持ち主が選んだ（2026-12-17）：タスクごとに別のエージェントが実装し、そのつど別のエージェントがレビューする（superpowers:subagent-driven-development）。#83・#84・#85 が終わったと知らせがあってから始める。

## 計画を書くときに確かめたこと

手元の使い捨ての Supabase（別名・別ポート）、`wrangler deploy --dry-run`、公式文書で確かめた。実装する人は、確かめ直さずに使ってよい。

**Supabase CLI 3.5.0**

- 接続先は `--remote=<接続文字列>` で渡す（`--db-url` は廃止予定）。`--remote` を付けないと**手元**が対象になる。`--remote=` と空で渡すとエラーになる
- 手元以外への変更は `--yes` がないと止まる。`db push --dry-run` と `db query --read-only` は `--yes` が要らない
- `--output-format json --agent no` を付けると、標準出力は JSON だけになる（案内は標準エラー）。`db query` は行の配列、`db push` は `{ upToDate, dryRun, migrations: [ファイル名], … }`
- 何もしないと、TLS でつながらないときに平文でつなぎ直す。`PGSSLMODE=require` を付けると止まる
- **接続に失敗すると、エラーに接続のユーザー名（`postgres.<プロジェクトの ID>`）が出る**。GitHub が伏せるのは Secrets の値そのものだけなので、ID とパスワードは別に伏せる必要がある
- `db push` は、反映先にしかない版があるとき（`DbPushMissingLocalError`）と、反映済みの最後の版より古い版を足したとき（`DbPushMissingRemoteError`）に止まる。**反映済みのファイルの中身を書き換えても気づかない**（「最新」と答える）
- 履歴の表 `supabase_migrations.schema_migrations` の `statements` をつなぎ、空白と `;` を除くと、今の13本すべてで元のファイルと一致した。中身の書き換えは、これで見つけられる
- 1本のマイグレーションの途中で失敗すると、その1本は丸ごと取り消される
- 手元以外への `db reset` は、`public` とほかの自作スキーマ、`auth.users` の行を消し、マイグレーションを流し直す。**データベースのコメント（`comment on database`）は残る**。手元への `db reset` ではコメントも消える
- 設定 `api.auto_expose_new_tables = false` で、「新しい表を自動で公開しない」プロジェクトと同じ状態を手元に作れる。この設定で今のマイグレーションを流すと、アカウントの作成が `permission denied for table platforms` で失敗し、結合テストは44件中39件が落ちる。Task 2 の権限を足すと、44件とも通り、pgTAP も全部通る

**GitHub Actions**

- 公式文書（Reuse workflows）の説明：呼ばれる側のジョブに `environment` を付けても、**呼ぶ側が何も渡さないと、値は空になり、エラーにもならない**。`secrets: inherit` か、名前を1つずつ書いて渡す。環境にしかない Secret も、名前で渡せる。→ 名前で渡す形を Task 1 で試す
- `uses:` のジョブには `environment` を書けない。`concurrency`・`permissions`・`needs`・`if` は書ける
- `environment` を付けたジョブが動くと、デプロイの記録（deployment）が自動でできる。承認が要るかは、この記録で見分ける
- 書かれていなかったこと：承認を断ったときの `needs.<ジョブ>.result` の値と、承認待ちの実行が `concurrency` の枠を持ち続けるか。→ どちらの場合でも安全な形にする（Task 7）
- `workflow_dispatch` は、ファイルが main に入るまで Actions の画面に出ない。→ マージ前の試しは、作業ブランチへのプッシュで動く一時のワークフローで行う（Task 9）

**Cloudflare**

- wrangler の `vars`・`r2_buckets`・`secrets` は環境に引き継がれない。`triggers`・`workers_dev`・`preview_urls`・`compatibility_date` は引き継がれる
- `[secrets] required = [...]` を書くと、足りない秘密の値があるときに公開が失敗する。ただし、**最上位に書くと、手元の `wrangler dev` が `.dev.vars` のうちその名前だけを読むようになる**（取得元のキーが読まれなくなる）。→ 環境の中にだけ書く
- `--var "ALLOWED_ORIGINS:tauri://localhost,http://tauri.localhost"` は、`:` と `,` を含んでも通り、ログでは `(hidden)` になる
- `workers_dev` が有効だと、版ごとの URL も既定で有効になる。→ `preview_urls = false` を書く
- `wrangler secret bulk --name <名前>` は、その名前の Worker がなければ空の Worker を作って秘密の値を入れる（#86 の手順で合っている）
- 無料プランの定期実行は、アカウントで5つまで（使うのは2つ）、1回の CPU 時間は **10ミリ秒** まで。バックアップの圧縮と暗号化がこれに収まるかは、手元では確かめられない。→ #87 の翌日の確認で見る（下の「マージの後」）

## 設計書にない細部で、この計画で決めたこと

- **目印**：`comment on database postgres` の文字列。確認用は `game-collection:staging`、本番は `game-collection:production`。完全に一致したときだけ通す
- **守りの重ね方**（作り直しが本番に向かないために）
  1. 作り直しのワークフローは `environment: staging` を直接書き、環境も接続先も入力で選べない。本番の接続文字列は、main でしか使えない `production-db` にしかない
  2. 作り直しのスクリプトは、接続先の種類を引数で受け取らない（常に確認用）
  3. `SUPABASE_DB_URL` と `VITE_SUPABASE_URL` が同じプロジェクトの ID を指すことを確かめる
  4. 目印が `game-collection:staging` であることを、消す直前に読んで確かめる
- **本番への反映**も、目印が `game-collection:production` でなければ止める（確認用の接続文字列を本番の環境に入れた間違いに気づくため）
- **wrangler の環境**：最上位は手元用（名前 `game-collection-relay-dev`）、`[env.production]`（`game-collection-relay`）、`[env.staging]`（`game-collection-relay-staging`）。最上位の R2 のバケットの名前は変えない（変えると、手元の `wrangler dev` に貯めた画像が見えなくなるため）。`relay/package.json` の `deploy` は消す（手元から、localhost を許す設定のまま公開できてしまうため）
- **公開に必須の秘密の値**：`SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`、`BACKUP_ENCRYPTION_KEY`、`IMAGE_SIGNING_KEY` の5つ。取得元のキーは、なくても中継役が動く作りなので必須にしない
- **古い版で上書きしない**：本番の中継役は、最後に公開に成功したコミットが今のコミットの先祖（または同じ）でなければ公開しない。古い実行のやり直しや、後から承認された古い実行で、新しい中継役が戻るのを防ぐ。前の状態に戻したいときは、取り消しのコミットを main に入れる
- **マイグレーションの書き方の確かめ**：公開済みのファイルの変更・削除・名前の変更と、公開済みの最後より古い時刻のファイルの追加は、確認用へ反映する前に止める
- **確認用へのアカウントと見本データの入れ直し**：手元のスクリプトで行う（メールアドレスとパスワードを GitHub に置かないため）。`seed:sample` は、`--staging` と環境変数 `SUPABASE_TARGET=staging` の両方があるときだけ、手元以外に入れる

## Global Constraints

- 値（URL、キー、ID、パスワード、メールアドレス）は、コード・計画・イシュー・コミット・実行ログのどこにも出さない。Secrets は名前だけを書く
- `secrets: inherit` は使わない。Secrets は使うステップの `env` にだけ渡し、ジョブやワークフロー全体の `env` には置かない。コマンドの文字列に `${{ secrets.… }}` を直接埋め込まない
- Secrets を使うワークフローは `pull_request`・`pull_request_target` で動かさない
- 使う Actions は SHA で固定する（`ci.yml` と同じ版：checkout v7.0.1、mise-action v5.5.0、`MISE_VERSION: 2025.12.13`、`persist-credentials: false`）
- ワークフローの `permissions` は `contents: read` を既定にし、足すのは使うジョブだけにする
- テストは `bun run test`（`bun test` は使わない）。先に書いて、落ちるのを確かめてから実装する
- 共有の手元の Supabase に `db reset` をしない（#96・#101 のセッションが使っている）。リセットが要る確認は、Task 2 の使い捨ての Supabase で行う
- ツールとパッケージの版は上げない
- 途中でプルリクエストを作らない。最後のコミットの後に1回だけ作る

## Review Focus

1. **Secrets が空のまま動く**（環境の作り忘れ、名前の打ち間違い、渡し方の誤り）：手元や別の接続先に向かわず、足りない Secret の名前を出して止まる。→ Task 3・6
2. **貼り付けた値の前後に空白や改行、URL の末尾に `/` がある**：そのまま動く。→ Task 3・5
3. **承認を忘れたまま、データベースの変更がない次のマージが来る**：前の変更が残っているので、もう一度承認を求める。中継役だけが先に出ない。→ Task 6
4. **古い実行をやり直す・後から承認する**：新しい中継役を古いもので上書きしない。→ Task 6
5. **並行して作ったブランチの、時刻が古いマイグレーションが後からマージされる**（#96 とこのブランチでも起こりうる）：確認用にも本番にも触る前に、ファイル名を直すよう伝えて止まる。→ Task 6

## ファイルの構成

| ファイル | 役割 |
| --- | --- |
| `supabase/migrations/<時刻>_service_role_grants.sql` | `service_role` への権限 |
| `scripts/deploy/target.ts` | 接続文字列と URL の確かめ、目印の決まり、伏せる値 |
| `scripts/deploy/history.ts` | マイグレーションのファイルと履歴の照合（通信なし） |
| `scripts/deploy/database.ts` | Supabase CLI を呼ぶところと、反映・作り直しの流れ |
| `scripts/deploy/relay.ts` | 中継役の公開 |
| `scripts/deploy/verify.ts` | 公開の後の、読むだけの確かめ |
| `scripts/deploy/github.ts` | GitHub の API と、実行結果の画面・出力・伏せ字 |
| `scripts/deploy/plan.ts` | CI を待つ、承認が要るかを決める、古い版かを確かめる |
| `scripts/deploy/cli.ts` | ワークフローから呼ぶ入り口 |
| `.github/workflows/supabase-migrate.yml` | データベースへの反映（`workflow_call`） |
| `.github/workflows/worker-deploy.yml` | 中継役の公開と確かめ（`workflow_call`） |
| `.github/workflows/deploy.yml` | main に入った後の順番 |
| `.github/workflows/reset-staging-database.yml` | 確認用の作り直し（手動） |

テストは `tests/scripts/deploy/*.test.ts` に置く。

---

### Task 1: main の取り込みと、Secrets の渡し方の試し

**前提:** #83・#84・#85 が終わったと持ち主から知らせがある。

**Files:**
- Create（一時。この Task の終わりに消す）: `.github/workflows/trial-secrets.yml`、`.github/workflows/trial-secrets-called.yml`

- [ ] **Step 1: main を取り込む**：`git fetch && git merge origin/main`。#96 のマイグレーションが入っているかを `ls supabase/migrations` で見る。`scripts/setup-worktree.sh` を実行し、`bun run test --run` が通るのを確かめる
- [ ] **Step 2: 準備を名前だけで確かめる**：`gh secret list --env <環境>` で `staging` が8つ、`production-db` が1つ、`production` が6つ。`gh api repos/yamarag/game-collection/environments` で、`production-db` に承認者がいて自分での承認が止められていないこと、`production-db` と `production` が `main` だけで動くこと。違えば持ち主に伝えて待つ
- [ ] **Step 3: 試しのワークフローを書く**
  - `trial-secrets-called.yml`（`workflow_call`）：入力 `environment`、Secrets は `staging` の8つを `required: false` で宣言。ジョブに `environment: ${{ inputs.environment }}`。8つを `env` に入れ、`bash` で `NAME=あり` か `NAME=空` だけを出す（値も長さも出さない）。`CLOUDFLARE_API_TOKEN` など1つでも空なら失敗
  - `trial-secrets.yml`：`on: push: branches: [<作業ブランチ>]`。ジョブは次のとおり
    - `by-name`：8つを `SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}` の形で渡して呼ぶ（**本命**）
    - `direct`：`environment: staging` を直接付け、同じ確認をする（代わりの作り方の確認）
    - `gate-a`〜`gate-c`：前のジョブが「失敗」「`if: false` で飛ばされ、承認が要る」「`if: false` で飛ばされ、承認が要らない」の3通りで、Task 7 の `production-relay` と同じ `if` を付けたジョブが、最後の1つでだけ動くことを見る
- [ ] **Step 4: プッシュして結果を見る**：`gh run watch`。期待：`by-name` と `direct` で8つとも「あり」、`gate-c` の後ろだけが動く
- [ ] **Step 5: 渡し方を決める**

  | `by-name` の結果 | 進め方 |
  | --- | --- |
  | 8つとも「あり」 | この計画のまま進む |
  | 1つでも「空」 | 下の「代わりの作り方」にする。Task 7 だけが変わり、Task 2〜6 は変わらない |
  | `direct` も「空」 | 渡し方の問題ではない。環境の名前か Secrets の入れ方を持ち主と確かめる |

  **代わりの作り方**：`supabase-migrate.yml` と `worker-deploy.yml` を、composite action（`.github/actions/supabase-migrate/action.yml`、`.github/actions/worker-deploy/action.yml`）にする。`deploy.yml` には `uses:` のジョブの代わりに、`environment:` を直接付けたふつうのジョブを4つ置き、checkout の後にその action を呼ぶ。Secrets はそのステップの `with:` で渡し、action の中ではコマンドに埋め込まず `env` で受ける。ジョブの名前・`needs`・`if`・`concurrency` は Task 7 のままにする。composite action も共通リポジトリからバージョンを指定して呼べるので、後で移せる
- [ ] **Step 6: 結果をこの計画の末尾の「着手後に決めたこと」に書き、一時の2つのファイルを消してコミット**：`docs(plan): record how environment secrets reach reusable workflows`

### Task 2: `service_role` への権限を明示する

**Files:**
- Create: `supabase/migrations/<時刻>_service_role_grants.sql`（時刻は、Task 1 で取り込んだ main の最後のマイグレーションより後）
- Modify: `supabase/tests/12_all_tables.test.sql`、`supabase/config.jsonc`
- Test: 上の pgTAP と、今ある結合テスト（`create-user`・`backup-restore` など）

**Interfaces:**
- Produces: `public` の9つの表で、`service_role` が `select, insert, update, delete` だけを持つ。新しい表には、明示しない限り何も付かない

- [ ] **Step 1: 使い捨ての Supabase を用意する**：共有のものに触れないため、スクラッチ用のフォルダに `supabase/` を写し、`config.jsonc` の `project_id` を `gc-p81-probe`、ポートの `5432x` を `5542x`、`inspector_port` を `8093` に変える。`supabase start --workdir <フォルダ>`（`-x` は `ci.yml` と同じ）で起動し、`SUPABASE_WORKDIR=<フォルダ>` を付けると `bun run test:integration` がこちらにつながる。終わったら `supabase stop --workdir <フォルダ> --no-backup` で消す
- [ ] **Step 2: 設定を本番に合わせる**：`config.jsonc` の `"auto_expose_new_tables"` を `false` にする（コメントに、本番と確認用のプロジェクトと同じにするためと書く）。これで CI の結合テストも、毎回この条件で走る
- [ ] **Step 3: 失敗するテストを書く**：`12_all_tables.test.sql` の `plan(6)` を `plan(10)` にし、次を足す（今ある検査と同じ `string_agg` の書き方で、期待値は空文字列）
  - 「service_role は public の全表で SELECT・INSERT・UPDATE・DELETE を持つ」：**持っていない**組を並べて空
  - 「service_role は public の全表で TRUNCATE・REFERENCES・TRIGGER を持たない」
  - 「新しい表とシーケンスには、service_role の権限が既定では付かない」：今ある `__default_acl_probe` と `__default_acl_probe_seq` を使う
  - 「service_role は public の関数を実行できない」
- [ ] **Step 4: 落ちるのを確かめる**：使い捨ての方で `supabase db reset`、`supabase test db`（足した検査が落ちる）、`bun run test:integration`（`permission denied for table platforms` で落ちる）
- [ ] **Step 5: マイグレーションを書く**：`postgres` の `public` の既定の権限から `service_role` を外し（表・シーケンス・関数）、今ある表と関数の権限を外してから、9つの表を名前で並べて `grant select, insert, update, delete … to service_role`。`grant … on all tables` は使わない（表を足したときに、権限を考え忘れたことが検査で分かるようにするため）。コメントに、使うのはアカウントの作成・見本データ・バックアップと戻しだと書く
- [ ] **Step 6: 通るのを確かめる**：使い捨ての方で `supabase db reset`、`supabase test db`、`bun run test:integration` が全部通る。続けて `auto_expose_new_tables` を `true` にして同じ3つを走らせ、どちらの設定でも同じ結果になるのを確かめてから `false` に戻す
- [ ] **Step 7: コミットしてプッシュし、CI を見る**：`feat(db): grant service_role explicitly and stop relying on default privileges`

### Task 3: 接続先の確かめと、伏せる値

**Files:**
- Create: `scripts/deploy/target.ts`
- Test: `tests/scripts/deploy/target.test.ts`

**Interfaces:**
- Produces:
  - `type Target = "staging" | "production"`
  - `const MARKERS: Record<Target, string>`（`game-collection:staging`、`game-collection:production`）
  - `requireEnv(env: Record<string, string | undefined>, names: string[]): Record<string, string>`（前後の空白を除く。空なら、足りない名前を全部並べて例外）
  - `type DbTarget = { url: string; projectRef: string; password: string }`
  - `parseDbUrl(raw: string): DbTarget`
  - `projectRefOf(supabaseUrl: string): string`
  - `assertSameProject(db: DbTarget, supabaseUrl: string): void`
  - `assertMarker(target: Target, actual: string | null): void`
  - `valuesToMask(env: Record<string, string | undefined>): string[]`

- [ ] **Step 1: 失敗するテストを書く**（値は `test-…` と `abcdefghijklmnopqrst` のような偽物）
  - `requireEnv({ A: " x\n", B: "" }, ["A", "B", "C"])` は `B` と `C` の両方の名前を含む例外。`A` だけなら `{ A: "x" }`
  - `parseDbUrl` が通すのは、`postgresql://`（`postgres://` も）、ユーザーが `postgres.<英小文字20字>`、ホストが `.pooler.supabase.com` で終わり、ポートが 5432 のものだけ。次はそれぞれ理由の分かる例外：Direct connection（`db.<ID>.supabase.co`）、ポート 6543（Transaction pooler）、`[YOUR-DATABASE-PASSWORD]` が残っている、パスワードがない、`localhost`
  - **どの例外の文にも、渡した接続文字列・ID・パスワードが入らない**（上の全部の場合で確かめる）
  - `projectRefOf("https://abcdefghijklmnopqrst.supabase.co/")` は末尾の `/` があっても ID を返す。`http://` とほかのドメインは例外
  - `assertSameProject` は ID が違えば例外。文は「SUPABASE_DB_URL と VITE_SUPABASE_URL が、別の Supabase プロジェクトを指しています」
  - `assertMarker("staging", x)` は、`x` が `game-collection:production`、`null`、`default administrative connection database`（Supabase の初期値）、`game-collection:staging `（末尾に空白）のときに例外で、`game-collection:staging` だけ通る。`production` も同じ
  - `valuesToMask` は、接続文字列から ID・パスワード（符号化を解いたものも）、`VITE_SUPABASE_URL` からホスト、`VITE_RELAY_URL` からホストと workers.dev の自分の名前を返す。読めない値があっても例外にせず、空の値は含めない
- [ ] **Step 2: 落ちるのを確かめる**：`bun run test --run tests/scripts/deploy/target.test.ts`
- [ ] **Step 3: 実装する**（`new URL()` を使う）
- [ ] **Step 4: 通るのを確かめてコミット**：`feat(deploy): validate database targets and markers`

### Task 4: データベースへの反映と作り直し

**Files:**
- Create: `scripts/deploy/history.ts`、`scripts/deploy/database.ts`
- Test: `tests/scripts/deploy/history.test.ts`、`tests/scripts/deploy/database.test.ts`

**Interfaces:**
- Consumes: Task 3 の全部
- Produces:
  - `type LocalMigration = { version: string; file: string; sql: string }`、`readLocalMigrations(dir: string): LocalMigration[]`（時刻の順）
  - `type AppliedMigration = { version: string; statements: string[] }`
  - `type HistoryDiff = { pending: string[]; missingLocally: string[]; changed: string[]; outOfOrder: string[] }`（`pending`・`changed`・`outOfOrder` はファイル名、`missingLocally` は版）
  - `compareHistory(local: LocalMigration[], applied: AppliedMigration[]): HistoryDiff`
  - `type RunSupabase = (args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>`（本物は環境変数に `PGSSLMODE=require` を付ける）
  - `migrateDatabase(opts: { target: Target; db: DbTarget; local: LocalMigration[]; run: RunSupabase }): Promise<{ applied: string[] }>`
  - `resetStagingDatabase(opts: { db: DbTarget; local: LocalMigration[]; run: RunSupabase }): Promise<{ applied: string[] }>`

- [ ] **Step 1: `history` の失敗するテストを書く**
  - 全部反映済みなら4つとも空。`statements` は、`;` がなく空白と改行が違っても一致とみなす
  - 手元だけにある新しい版は `pending`。反映済みの最後より古い版は `pending` ではなく `outOfOrder`
  - 反映先だけにある版は `missingLocally`。中身が違う版は `changed`
  - 履歴が空（初めて）なら、全部が `pending`
  - 今の `supabase/migrations/` を読むと、時刻の順で、`version` に重なりがない
- [ ] **Step 2: `database` の失敗するテストを書く**（`run` は、引数を記録して決めた JSON を返す偽物）
  - `migrateDatabase` の順番：目印を読む → 履歴の表があるか（`to_regclass`）→ 履歴を読む → `db push --yes` → もう一度履歴を読む。読むだけの呼び出しには `--read-only` が付く
  - 目印が違うと、`db push` も `db reset` も**一度も呼ばれない**（`target` が `staging`・`production` の両方と、`resetStagingDatabase`）
  - 反映するものがなければ `db push` を呼ばず、`{ applied: [] }`
  - `missingLocally` か `changed` があれば `db push` を呼ばずに例外。`staging` の文は「確認用のデータベースが main とずれています。Actions の『確認用のデータベースを作り直す』を main で実行してから、この実行の失敗したジョブをやり直してください」。`production` の文は「本番のデータベースの履歴が、リポジトリと合いません。自動では直しません」
  - `outOfOrder` があれば例外。文に、新しい時刻にファイル名を直すことが入る
  - `db push` の後に `pending` が残っていれば例外
  - `resetStagingDatabase` は、`db reset` の引数が `--remote=<接続文字列>`・`--no-seed`・`--yes` を含み、**目印を読んだすぐ次の呼び出しが `db reset`**。終わった後にもう一度目印と履歴を読み、目印が残っていて差がないことを確かめる
  - どの呼び出しにも、空でない `--remote=` が付く（付け忘れると手元が対象になるため）
  - CLI が失敗したら標準エラーを添えて例外。接続文字列・ID・パスワードは `***` に置き換える
- [ ] **Step 3: 落ちるのを確かめて、実装する**。読み出しの SQL は次の3つ。どの呼び出しにも `--output-format json --agent no` を付ける

  ```sql
  select shobj_description(oid, 'pg_database') as marker from pg_database where datname = current_database()
  select to_regclass('supabase_migrations.schema_migrations') is not null as present
  select version, statements from supabase_migrations.schema_migrations order by version
  ```

- [ ] **Step 4: 通るのを確かめる**：`bun run test --run tests/scripts/deploy`
- [ ] **Step 5: 本物の CLI で確かめる**：Task 2 の使い捨ての Supabase の前に TCP の中継を置き（手元と違うポートにすると、CLI が手元以外として扱う）、`run` に本物の CLI を渡して `resetStagingDatabase` と `migrateDatabase` を呼ぶ。この確認だけは `DbTarget` を直接組み立て、`PGSSLMODE` を外す（使い捨ての方は TLS を話さない）。目印がないと何も変わらずに止まること、目印を付けると作り直せて目印が残ること、履歴のファイルを1文字変えると `changed` で止まることを見る。確認用のコードはコミットしない
- [ ] **Step 6: コミット**：`feat(deploy): migrate and reset databases behind marker checks`

### Task 5: 中継役の環境と公開、公開の後の確かめ

**Files:**
- Modify: `relay/wrangler.toml`、`relay/package.json`（`deploy` を消す）
- Create: `scripts/deploy/relay.ts`、`scripts/deploy/verify.ts`
- Test: `tests/scripts/deploy/wrangler-config.test.ts`、`tests/scripts/deploy/relay.test.ts`、`tests/scripts/deploy/verify.test.ts`

**Interfaces:**
- Consumes: Task 3 の `Target`・`requireEnv`
- Produces:
  - `parseAllowedOrigins(raw: string): string[]`
  - `relayDeployArgs(target: Target, origins: string[]): string[]`
  - `type VerifyOptions = { supabaseUrl: string; publishableKey: string; relayUrl: string; origins: string[]; fetch: typeof fetch; wait: (ms: number) => Promise<void> }`
  - `verifyDeployment(opts: VerifyOptions): Promise<void>`（だめなところを全部並べて例外）

- [ ] **Step 1: 設定の失敗するテストを書く**：ファイルの先頭に `// @vitest-environment node` を付け、`createRequire` で `relay/package.json` から解決した `wrangler` の `unstable_readConfig({ config, env })` で読む

  | | 最上位（手元） | `staging` | `production` |
  | --- | --- | --- | --- |
  | `name` | `game-collection-relay-dev` | `game-collection-relay-staging` | `game-collection-relay` |
  | `IMAGES` / `DATA` のバケット | `game-collection-images` / `-data` | `game-collection-images-staging` / `-data-staging` | `game-collection-images` / `-data` |
  | `IMAGE_STORAGE_LIMIT_BYTES` | `8000000000` | `500000000` | `8000000000` |
  | `ALLOWED_ORIGINS` | 今のまま | 書かない | 書かない |
  | `secrets.required` | なし | 上で決めた5つ | 上で決めた5つ |

  加えて、`staging` と `production` で `crons` が `["0 18 * * *"]`、`workers_dev` が `true`、`preview_urls` が `false`。バケットの名前が、2つの環境で1つも重ならない
- [ ] **Step 2: 公開の失敗するテストを書く**
  - `parseAllowedOrigins(" tauri://localhost, http://tauri.localhost\n")` は2つ。空・`*`・パスつきの URL・`http://localhost:5173` は例外（公開した中継役が、手元の画面を受け付けないようにする）
  - `relayDeployArgs("staging", ["tauri://localhost", "http://tauri.localhost"])` は `["deploy", "--env", "staging", "--var", "ALLOWED_ORIGINS:tauri://localhost,http://tauri.localhost"]`
- [ ] **Step 3: 確かめの失敗するテストを書く**（偽の `fetch`）
  - Supabase：`GET <URL>/auth/v1/settings`（`apikey` に公開用キー）だけを呼ぶ。`disable_signup` が `true`、`external.anonymous_users` が `false` なら通る。`disable_signup` が `false`、項目がない、200 以外は例外で、「新規登録が無効になっていません」などの文。**登録の API（`/auth/v1/signup`）は呼ばない**
  - 中継役：`GET /health` が `{ ok: true }`。`GET /lookup?jan=2000000000015` は、ログイン情報なしで 401、`authorization: Bearer test-invalid-token` でも 401（503 なら「中継役から Supabase につながりません」。中継役の `SUPABASE_URL` の誤りに気づくため）
  - 許可：`OPTIONS /lookup` に `origins` のそれぞれを付けると `access-control-allow-origin` がその値。`https://not-allowed.example` と `http://localhost:5173` には付かない
  - 公開の直後はつながらないことがあるので、通信の失敗と 404・5xx は3秒おきに10回までやり直す。`disable_signup: false` はやり直さない
  - `relayUrl`・`supabaseUrl` の末尾の `/` があっても、二重にならない
  - 例外の文に URL とキーが入らない
- [ ] **Step 4: 落ちるのを確かめて、実装する**
- [ ] **Step 5: 通るのを確かめる**：`bun run test --run tests/scripts/deploy`、`bun run --cwd relay test --run`、`bun run --cwd relay typecheck`。`relay/` で `bunx wrangler deploy --dry-run --env staging` と `--env production` が通り、バケットと上限が表のとおり。`bun run --cwd relay dev` が今の `relay/.dev.vars` で起動し、`/health` が返る
- [ ] **Step 6: コミット**：`feat(relay): add staging and production environments with post-deploy checks`

### Task 6: 始めてよいか・承認が要るかを決める

**Files:**
- Create: `scripts/deploy/github.ts`、`scripts/deploy/plan.ts`、`scripts/deploy/cli.ts`
- Test: `tests/scripts/deploy/plan.test.ts`、`tests/scripts/deploy/cli.test.ts`

**Interfaces:**
- Consumes: Task 3〜5 の全部
- Produces:
  - `type GitHubApi = { get<T>(path: string): Promise<T> }`（`GITHUB_TOKEN` と `GITHUB_REPOSITORY` を使う）
  - `waitForCi(opts: { api: GitHubApi; sha: string; workflow: string; wait: (ms: number) => Promise<void>; timeoutMs: number }): Promise<void>`
  - `lastSuccessfulSha(api: GitHubApi, environment: string): Promise<string | null>`
  - `type MigrationChange = { status: "A" | "M" | "D"; file: string }`
  - `planProduction(opts: { base: string | null; baseFiles: string[]; changes: MigrationChange[] }): { needsApproval: boolean; files: string[] }`
  - `assertNotOlder(opts: { last: string | null; head: string; isAncestor: (a: string, b: string) => Promise<boolean> }): Promise<void>`
  - `bun scripts/deploy/cli.ts <wait-for-ci | plan | mask | migrate --target <t> | reset-staging | relay --target <t> | verify>`

- [ ] **Step 1: `plan` の失敗するテストを書く**
  - `waitForCi`：見るのは、そのコミットの、`main` への `push` で動いた `ci.yml` の実行。まだない・実行中なら待ち、`success` で終わる。`failure`・`cancelled` は例外。60分で時間切れの例外
  - `lastSuccessfulSha`：新しい順に見て、状態の一覧に `success` が**一度でも**あった最初の記録のコミットを返す（後から `inactive` になるため）。承認待ち（`waiting`）・断られた・失敗した記録は飛ばす。1ページ目（100件）になければ次のページも見る。1つもなければ `null`
  - `planProduction`：
    - `base` が `null`（初めて）なら、全部のファイルで `needsApproval: true`
    - 変更がなければ `{ needsApproval: false, files: [] }`
    - 追加があれば `needsApproval: true`、`files` は時刻の順
    - **前の変更が承認されないまま、マイグレーションを含まないコミットが続いた場合**：`base` が前の成功のままなので、前の追加が `changes` に残り、`needsApproval: true`
    - `M`・`D` は例外（「公開済みのマイグレーションは変えられません。新しいファイルを足してください」とファイル名）
    - `baseFiles` の最後より古い時刻の追加は例外（「時刻を今に直してください」とファイル名）
  - `assertNotOlder`：`last` が `null`・`head` と同じ・先祖なら通る。`head` より新しい、または別の枝なら例外（「もっと新しい版が公開済みです」）
- [ ] **Step 2: `cli` の失敗するテストを書く**
  - 知らないコマンド、`--target` の付け忘れ・知らない値は、使い方を出して終了コード 1
  - `reset-staging` に `--target production` を付けると、無視せずに終了コード 1
  - Secrets が空なら、足りない名前を出して終了コード 1。Supabase CLI・wrangler・通信を呼ばない（`migrate`・`reset-staging`・`relay`・`verify` の全部）
- [ ] **Step 3: 落ちるのを確かめて、実装する**
  - `mask`：`valuesToMask` の値を `::add-mask::` で出す。ほかには何も出さない。各ワークフローで、Secrets を使う最初のステップにする
  - `plan`：`production-db` の最後の成功を `base` にし、`git diff --name-status --no-renames <base> HEAD -- supabase/migrations` と `git ls-tree -r --name-only <base> -- supabase/migrations` を読む。`base` が手元の履歴にない・先祖でないときは例外。出力に `needs-approval=true|false`。`GITHUB_STEP_SUMMARY` に「本番のデータベースに反映する SQL」の見出しと、各ファイルのそのコミットへのリンクを並べる。なければ「データベースの変更はありません」
  - `migrate`：`staging` のときだけ `VITE_SUPABASE_URL` も必須にし、`assertSameProject` を通す。反映したファイル名を実行結果の画面に出す
  - `reset-staging`：常に `assertSameProject` を通す。実行結果の画面に、作り直したブランチとコミット、アカウントと見本データを入れ直すコマンド（Task 8）を出す
  - `relay --target production`：公開の前に `lastSuccessfulSha(api, "production")` で `assertNotOlder` を通す。`staging` では確かめない（ブランチの試しの後に main を出せなくなるため）
- [ ] **Step 4: 通るのを確かめてコミット**：`feat(deploy): decide when production needs approval`

### Task 7: ワークフロー

**Files:**
- Create: `.github/workflows/supabase-migrate.yml`、`.github/workflows/worker-deploy.yml`、`.github/workflows/deploy.yml`、`.github/workflows/reset-staging-database.yml`
- Test: `tests/scripts/deploy/workflows.test.ts`

**Interfaces:**
- Consumes: Task 6 の `cli.ts`。Task 1 で決めた Secrets の渡し方

- [ ] **Step 1: 失敗するテストを書く**（YAML のファイルを文字列として読む。新しいパッケージは足さない）
  - 4つのどれにも `secrets: inherit`・`pull_request` がない
  - ほかのリポジトリの Actions は、どれも40桁の SHA で固定されている
  - `run:` の中に `${{ secrets.` がない
  - `reset-staging-database.yml`：`environment: staging` があり、`production` という文字列がない。`workflow_dispatch` に `inputs` がない
  - `deploy.yml`：`production-relay` の `if` が、下に書く式とちょうど同じ
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 呼ばれる側の2つを書く**
  - どちらも、入力は `environment` と `target`。ジョブに `environment: ${{ inputs.environment }}`。準備は checkout → mise-action（`install: false`）→ `mise install node bun`（`supabase-migrate.yml` は `aqua:supabase/cli` も）→ `bun install --frozen-lockfile` → `mask`
  - Secrets は `required: false` で宣言する（公式文書のとおり、`required` は渡したかどうかしか見ないため。空かどうかは `requireEnv` が見る）
  - `supabase-migrate.yml`：Secrets は `SUPABASE_DB_URL`・`VITE_SUPABASE_URL`。`migrate --target` を走らせる。制限時間15分
  - `worker-deploy.yml`：Secrets は `CLOUDFLARE_ACCOUNT_ID`・`CLOUDFLARE_API_TOKEN`・`RELAY_ALLOWED_ORIGINS`・`VITE_SUPABASE_URL`・`VITE_SUPABASE_PUBLISHABLE_KEY`・`VITE_RELAY_URL`。`relay --target` → `verify`。`permissions` に `deployments: read`、checkout は `fetch-depth: 0`。制限時間15分
- [ ] **Step 4: `deploy.yml` を書く**：`on: push: branches: [main]`。全体の `concurrency` は `group: deploy`、`cancel-in-progress: false`（待っている実行が新しいものに置き換わっても、差は最後の成功から見るので、飛ばした変更も反映される）

  | ジョブ | `needs` | 中身 |
  | --- | --- | --- |
  | `ci` | なし | `wait-for-ci`。`permissions` に `actions: read`。制限時間65分 |
  | `plan` | `ci` | `plan`。`permissions` に `deployments: read`、`fetch-depth: 0`。出力 `needs-approval` |
  | `staging-database` | `plan` | `supabase-migrate.yml`（`staging`）。`concurrency: { group: staging-database, queue: max }` |
  | `staging-relay` | `staging-database` | `worker-deploy.yml`（`staging`） |
  | `production-database` | `plan`、`staging-relay` | `if: needs.plan.outputs.needs-approval == 'true'`。`supabase-migrate.yml`（環境 `production-db`、`target` は `production`） |
  | `production-relay` | `plan`、`staging-relay`、`production-database` | 下の `if`。`worker-deploy.yml`（`production`） |

  ```yaml
  if: >-
    ${{ !cancelled()
    && needs.plan.result == 'success'
    && needs.staging-relay.result == 'success'
    && (needs.production-database.result == 'success'
    || (needs.production-database.result == 'skipped' && needs.plan.outputs.needs-approval == 'false')) }}
  ```

  進んでよい場合だけを並べた式なので、承認を断ったときの `result` がどの値でも、後ろへ進まない。承認待ちの間は `production-database` が終わらないので、始まらない

  | `needs-approval` | `production-database` | 中継役の公開 |
  | --- | --- | --- |
  | `true` | 承認待ち | 始まらない |
  | `true` | 成功 | 進む |
  | `true` | 断られた・失敗・取り消し・飛ばされた | 進まない |
  | `false` | 飛ばされた | 進む |
  | 空（`plan` の失敗） | 飛ばされた | 進まない |

- [ ] **Step 5: `reset-staging-database.yml` を書く**：名前は「確認用のデータベースを作り直す」。`on: workflow_dispatch`（入力なし。ブランチは Actions の画面の「Use workflow from」で選ぶ）。ジョブは1つで `environment: staging` を直接書き、`concurrency` は上の `staging-database` と同じ（反映と作り直しが重ならないように）。`mask` → `reset-staging`
- [ ] **Step 6: 通るのを確かめてコミット**：`ci: deploy database and relay through staging, approval and production`

### Task 8: 確認用のアカウントと見本データ、説明の更新

**Files:**
- Modify: `scripts/seed-sample.ts`、`tests/scripts/seed-sample.test.ts`、`README.md`、`CLAUDE.md`、`relay/.dev.vars.example`

**Interfaces:**
- Produces: `assertSampleTarget(url: string, opts: { staging: boolean; target: string | undefined }): void`、`SeedOptions` に `staging?: boolean`。`assertLocalSupabase` は変えない（E2E が使っている）

- [ ] **Step 1: 失敗するテストを書く**
  - 手元の URL は、`staging` に関係なく通る
  - `https://abcdefghijklmnopqrst.supabase.co` が通るのは、`staging: true` と `target: "staging"` の両方があるときだけ。片方だけ、`target: "production"`、`http://`、ほかのドメインは例外
- [ ] **Step 2: 落ちるのを確かめて、実装する**：`--staging` を引数に足し、`SUPABASE_TARGET` を読む。知らない引数は使い方を出して止める
- [ ] **Step 3: README を直す**：冒頭の「いまは…」を今の段階に合わせ、「本番と確認用」の節を足す
  - 公開の順番と承認のしかた、止まったときの見方（CI の失敗、確認用のずれ、古い時刻のマイグレーション）
  - 確認用の作り直しと、その後の入れ直し。普段の `bun run user:create` は手元につながるので、次の形で書く

    ```bash
    mise exec -- bun --env-file=.env.admin-staging.local scripts/create-user.ts <メールアドレス>
    mise exec -- bun --env-file=.env.admin-staging.local scripts/seed-sample.ts <メールアドレス> --staging
    ```

  - 「中継役」の節の「P8 で行う」を、秘密の値の入れ方（`--name`）に置き換える
- [ ] **Step 4: CLAUDE.md の「Supabase」に足す**
  - 新しい表には、`authenticated` と `service_role` への権限をマイグレーションで明示する（`12_all_tables.test.sql` が確かめる）
  - マイグレーションの時刻は main の最後より後にする。main に入ったファイルは書き換えず、新しいファイルを足す。公開済みの1つ前の PC版でも動く形で変える
  - 本番と確認用への反映は `deploy.yml` だけが行う。手元から `supabase db push --remote`・`db reset --remote`・`wrangler deploy` をしない
- [ ] **Step 5: 通るのを確かめてコミット**：`feat(scripts): allow sample data on staging only`

### Task 9: 確認用で通して試す

**前提:** #86 の確認用の分（`game-collection-relay-staging` の秘密の値）が終わっている。終わっていなければ、持ち主に頼んで待つ。

**Files:**
- Create（一時。この Task の終わりに消す）: `.github/workflows/trial-staging.yml`

- [ ] **Step 1: 一時のワークフローを書く**：`on: push: branches: [<作業ブランチ>]`。順に
  1. `environment: staging` のジョブで `migrate --target production` を、`SUPABASE_DB_URL` に確認用の値を入れて走らせ、**目印の違いで失敗する**ことを確かめる（`continue-on-error` と、その次のステップでの確認）
  2. 作り直し（`reset-staging`）
  3. `supabase-migrate.yml`（`staging`。反映するものがない、になる）
  4. `worker-deploy.yml`（`staging`。公開と確かめ）
- [ ] **Step 2: プッシュして結果を見る**：4つとも期待どおり。ログをダウンロードして、プロジェクトの ID、`supabase.co`・`workers.dev` の URL、パスワードが出ていないのを確かめる（`gh run view <ID> --log` を `grep -nE 'postgres\.[a-z]{20}|[a-z0-9-]+\.workers\.dev|[a-z]{20}\.supabase\.co'` に通して0件）。出ていたら `valuesToMask` とテストに足し、持ち主に伝えてその実行のログを消してよいか確かめる
- [ ] **Step 3: うまくいかないときの見分け方**：目印がない → #83 の目印の手順。秘密の値が足りない → #86。`disable_signup` が `false` → #83 の新規登録の手順。どれも持ち主に伝えて待つ
- [ ] **Step 4: 一時のワークフローを消してコミット**：`ci: remove the staging trial workflow`。この後のレビューでマイグレーションを変えたら、確認用がずれるので、この Task をもう一度行う

### Task 10: レビューとプルリクエスト

- [ ] **Step 1: 全部のテスト**：`bun run test --run`、`bun run lint`、`bun run typecheck`、`bun run format:check`、`bun run --cwd relay test --run`。プッシュして CI が通るのを確かめる
- [ ] **Step 2: 手元の Codex のレビュー**：`codex review --base main`。指摘は1件ずつ判断する
- [ ] **Step 3: Claude の最終レビュー**（superpowers:requesting-code-review）。重点は、作り直しの守り、Secrets の出どころ、`production-relay` の `if`
- [ ] **Step 4: main を取り込む**。マイグレーションの時刻が main の最後より後のままかを確かめ、古くなっていたら付け直して Task 9 をやり直す
- [ ] **Step 5: プルリクエストを作る**。説明に、#86 の残り（本番の分）がマージ前に要ること、マージすると確認用へすぐ出て、本番は承認待ちになることを書く。`CLAUDE.md` のとおり、Codex の指摘への対応と、コンフリクトの確認まで行う。マージは持ち主の依頼を待つ

## マージの後（持ち主の #87 と合わせて行うこと）

1. main にマージしてプッシュしたら、`deploy.yml` が承認待ちになるまでを見届け、持ち主に #87 の手順を伝える。初めてなので、全部のマイグレーションが承認の一覧に出る
2. 承認の後、`production-relay` と `verify` が通ったのを確かめる
3. 翌日、#87 の 5（両方のバックアップのファイル）を持ち主が確かめる。ファイルがなければ、Cloudflare の Worker の画面で定期実行の記録を見る。CPU 時間の超過（無料プランは1回10ミリ秒）なら、新しいイシューにして直し方を相談する

## 着手後に決めたこと

（実装しながら書き足す。Task 1 の試しの結果もここに書く）
