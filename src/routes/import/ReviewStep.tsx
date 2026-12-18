import { useMemo, useState } from "react";
import { normalizeForSearch } from "@/collection/search";
import type { Collection } from "@/collection/types";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import type { useImportSession } from "@/import/ImportSessionContext";
import type { LookupResult } from "@/import/lookup";
import type { ImportRow } from "@/import/mapping";
import {
  csvTitleCleaned,
  initialDecision,
  NEW_WORK,
  planImport,
  rowWorkChoice,
  type PlannedRow,
} from "@/import/plan";
import type { ImportState } from "@/import/session";
import { SOURCE_LABELS } from "@/register/labels";
import { SourceCredits } from "@/register/SourceCredits";
import { cn } from "@/lib/utils";
import { CandidateImage } from "../register/CandidateImage";
import { CandidateDialog } from "./CandidateDialog";
import { ChoiceSelect } from "./ChoiceSelect";

type ReviewState = Extract<ImportState, { step: "review" }>;
type Session = ReturnType<typeof useImportSession>;

type Status = LookupResult["status"] | "pending" | "none";
const STATUS_LABELS: Record<Status, string> = {
  found: "見つかった",
  multiple: "候補が複数",
  not_found: "見つからない",
  error: "失敗",
  pending: "問い合わせ待ち",
  none: "問い合わせなし",
};

type Tab =
  "all" | "found" | "multiple" | "not_found" | "duplicate" | "platform" | "error" | "rejected";
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "すべて" },
  { id: "found", label: "見つかった" },
  { id: "multiple", label: "候補が複数" },
  { id: "not_found", label: "見つからない" },
  { id: "duplicate", label: "すでに持っている" },
  { id: "platform", label: "機種違い" },
  { id: "error", label: "失敗" },
  { id: "rejected", label: "取り込まない" },
];

const SMALL = "h-9 rounded-[10px] px-3.5 font-normal";

// 3段目：問い合わせの進み具合と、行ごとの確認
export function ReviewStep({
  state,
  collection,
  relayAvailable,
  session,
}: {
  state: ReviewState;
  collection: Collection;
  relayAvailable: boolean;
  session: Session;
}) {
  const { rows, lookups, decisions, phase, dispatch } = { ...state, dispatch: session.dispatch };
  const [tab, setTab] = useState<Tab>("all");
  const [dialogRow, setDialogRow] = useState<number | null>(null);

  const plan = useMemo(
    () => state.plan ?? planImport(collection, rows, lookups, decisions),
    [state.plan, collection, rows, lookups, decisions],
  );
  const planByRow = new Map(plan.map((p) => [p.rowNumber, p]));
  const platformById = new Map(collection.platforms.map((p) => [p.id, p]));
  const platformLabels = (ids: string[]) =>
    ids.map((id) => platformById.get(id)?.shortLabel ?? "").join("・");
  const statusOf = (row: ImportRow): Status =>
    lookups[row.rowNumber]?.status ?? (relayAvailable ? "pending" : "none");

  const counts: Record<Tab, number> = {
    all: rows.length,
    found: 0,
    multiple: 0,
    not_found: 0,
    duplicate: plan.filter((p) => p.duplicate).length,
    platform: plan.filter((p) => p.crossPlatform.length > 0).length,
    error: 0,
    rejected: state.rejected.length,
  };
  for (const row of rows) {
    const s = statusOf(row);
    if (s === "found" || s === "multiple" || s === "not_found" || s === "error") counts[s]++;
  }
  const visible = rows.filter((row) => {
    if (tab === "all") return true;
    if (tab === "duplicate") return Boolean(planByRow.get(row.rowNumber)?.duplicate);
    if (tab === "platform") return Boolean(planByRow.get(row.rowNumber)?.crossPlatform.length);
    return statusOf(row) === tab;
  });

  const looked = Object.keys(lookups).length;
  const pending = relayAvailable ? rows.length - looked : 0;
  const unresolved = plan.filter((p) => p.action.kind === "unresolved").length;
  const copies = rows.reduce((sum, row) => {
    const p = planByRow.get(row.rowNumber);
    return p?.action.kind === "register" ? sum + row.count : sum;
  }, 0);
  const registering = phase === "registering";
  const registered = Object.values(state.progress).reduce((s, p) => s + p.registered, 0);
  const blocker =
    phase === "lookup" || pending > 0
      ? "問い合わせが終わっていません"
      : unresolved > 0
        ? `候補を選んでいない行が${unresolved}行あります`
        : copies === 0
          ? "登録する行がありません"
          : null;
  const errorRows = rows.filter((r) => statusOf(r) === "error").map((r) => r.rowNumber);
  const dialog = dialogRow === null ? null : rows.find((r) => r.rowNumber === dialogRow);
  const dialogLookup = dialog ? lookups[dialog.rowNumber] : undefined;

  return (
    <div className="grid gap-6">
      {relayAvailable ? (
        <div className="grid gap-2">
          <div className="flex h-9 items-center gap-3">
            <p className="text-[15px] tabular-nums">
              問い合わせ {looked} / {rows.length} 行
            </p>
            {phase === "lookup" && (
              <Button variant="outline" className={SMALL} onClick={session.pause}>
                中断する
              </Button>
            )}
            {phase === "paused" && pending > 0 && (
              <Button variant="outline" className={SMALL} onClick={() => session.lookup()}>
                続きを問い合わせる
              </Button>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="問い合わせの進み具合"
            aria-valuemin={0}
            aria-valuemax={rows.length}
            aria-valuenow={looked}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-selection transition-[width] motion-reduce:transition-none"
              style={{ width: `${rows.length ? (looked / rows.length) * 100 : 0}%` }}
            />
          </div>
          {state.message && (
            <p
              role="alert"
              className="rounded-[10px] bg-destructive/8 px-4 py-3 text-sm text-destructive"
            >
              {state.message}
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-[10px] bg-muted px-4 py-3 text-sm text-muted-foreground">
          中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元には問い合わせず、CSV
          の内容で登録します
        </p>
      )}

      <div role="tablist" aria-label="行の絞り込み" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex h-9 items-center gap-1 rounded-[10px] px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tab === t.id
                ? "bg-selection-soft text-selection"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t.label}
            <span className="min-w-[2ch] text-right tabular-nums">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {!registering && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className={SMALL}
            onClick={() => dispatch({ type: "decideAll", change: { duplicate: "add" } })}
          >
            重なる行をすべて追加
          </Button>
          <Button
            variant="outline"
            className={SMALL}
            onClick={() => dispatch({ type: "decideAll", change: { duplicate: "skip" } })}
          >
            重なる行をすべて飛ばす
          </Button>
          <Button
            variant="outline"
            className={SMALL}
            onClick={() => dispatch({ type: "decideAll", change: { unresolved: "csv" } })}
          >
            未選択の行をCSVの内容で登録
          </Button>
          {errorRows.length > 0 && relayAvailable && phase !== "lookup" && (
            <Button variant="outline" className={SMALL} onClick={() => session.lookup(errorRows)}>
              失敗した行をもう一度問い合わせる
            </Button>
          )}
        </div>
      )}

      {tab === "rejected" ? (
        <ul aria-label="取り込まない行" className="grid gap-1 text-sm">
          {state.rejected.map((r) => (
            <li key={r.rowNumber} className="flex gap-3">
              <span className="w-12 tabular-nums text-muted-foreground">{r.rowNumber}行目</span>
              <span className="min-w-0 flex-1">{r.title || "（タイトルなし）"}</span>
              <span className="text-muted-foreground">{r.reason}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-[12px] border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/60 text-left text-[13px] text-muted-foreground">
              <tr>
                {["行", "CSV", "結果", "登録する内容", "登録先", "本数"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-normal whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const planned = planByRow.get(row.rowNumber);
                const lookup = lookups[row.rowNumber];
                const status = statusOf(row);
                const platform = platformById.get(row.platformId);
                return (
                  <tr key={row.rowNumber} className="border-t align-top">
                    <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                      {row.rowNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="block">{row.title}</span>
                      {platform && (
                        <span className="mt-1 inline-block">
                          <PlatformBadge platform={platform} />
                        </span>
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2.5",
                        status === "error" && "text-destructive",
                        (status === "multiple" || status === "not_found") &&
                          "text-muted-foreground",
                      )}
                    >
                      <span className="whitespace-nowrap">{STATUS_LABELS[status]}</span>
                      {lookup?.status === "error" && (
                        <span className="mt-1 block max-w-56 text-[13px]">{lookup.message}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <ResolvedCell
                        planned={planned}
                        rowNumber={row.rowNumber}
                        csvTitle={row.title}
                        // 結果のない行（見つからない・失敗）も、CSV の内容か取り込まないかを選べる
                        canChoose={status !== "pending" && !registering}
                        onChoose={() => setDialogRow(row.rowNumber)}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      {planned && (
                        <TargetCell
                          planned={planned}
                          collection={collection}
                          platformLabels={platformLabels}
                          locked={registering}
                          onChange={(decision) =>
                            dispatch({ type: "decide", rowNumber: row.rowNumber, decision })
                          }
                        />
                      )}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{row.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <SourceCredits />

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t bg-background px-4 py-3">
        {registering ? (
          <p className="text-[15px] tabular-nums">
            登録中 {registered} / {copies} 本
          </p>
        ) : (
          <>
            <Button
              className="h-11 rounded-[10px] px-5"
              disabled={blocker !== null}
              onClick={() => void session.register(collection)}
            >
              {copies}本を登録する
            </Button>
            {blocker && <span className="text-sm text-muted-foreground">{blocker}</span>}
            <Button
              variant="outline"
              className="ml-auto h-11 rounded-[10px] px-5"
              onClick={session.reset}
            >
              取り込みをやめる
            </Button>
          </>
        )}
      </div>

      {dialog && (
        <CandidateDialog
          open
          rowNumber={dialog.rowNumber}
          csvTitle={dialog.title}
          candidates={dialogLookup && "candidates" in dialogLookup ? dialogLookup.candidates : []}
          choice={(decisions[dialog.rowNumber] ?? initialDecision(dialogLookup)).candidate}
          onDecide={(candidate) => {
            dispatch({ type: "decide", rowNumber: dialog.rowNumber, decision: { candidate } });
            setDialogRow(null);
          }}
          onClose={() => setDialogRow(null)}
        />
      )}
    </div>
  );
}

function ResolvedCell({
  planned,
  rowNumber,
  csvTitle,
  canChoose,
  onChoose,
}: {
  planned: PlannedRow | undefined;
  rowNumber: number;
  csvTitle: string;
  canChoose: boolean;
  onChoose: () => void;
}) {
  const resolved = planned?.resolved;
  const unresolved = planned?.action.kind === "unresolved";
  return (
    <div className="flex items-start gap-2.5">
      {resolved && resolved.source !== "manual" && (
        <CandidateImage url={resolved.imageUrl} className="w-[36px]" />
      )}
      <div className="min-w-0 flex-1">
        {resolved ? (
          <>
            <span className="block">{resolved.title}</span>
            {resolved.editionName && (
              <span className="mt-0.5 block text-[13px]">版：{resolved.editionName}</span>
            )}
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {resolved.source !== "manual"
                ? SOURCE_LABELS[resolved.source]
                : csvTitleCleaned(csvTitle)
                  ? "CSV の内容（機種の語を除く）"
                  : "CSV の内容"}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">{unresolved ? "未選択" : "取り込まない"}</span>
        )}
        {canChoose && (
          <Button
            variant={unresolved ? "default" : "outline"}
            aria-label={`${rowNumber}行目の候補を選ぶ`}
            className="mt-1.5 h-8 rounded-[8px] px-3 text-[13px] font-normal"
            onClick={onChoose}
          >
            {unresolved ? "候補を選ぶ" : "変える"}
          </Button>
        )}
      </div>
    </div>
  );
}

function TargetCell({
  planned,
  collection,
  platformLabels,
  locked,
  onChange,
}: {
  planned: PlannedRow;
  collection: Collection;
  platformLabels: (platformIds: string[]) => string;
  locked: boolean;
  onChange: (decision: { duplicate?: "add" | "skip"; workId?: string | null }) => void;
}) {
  const { action, duplicate, similarWorks, rowWorks, crossPlatform, rowNumber } = planned;
  if (duplicate) {
    return (
      <div className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">
          すでに持っています（{duplicate.copies}本）
        </span>
        {locked ? (
          <span>{action.kind === "register" ? "複数本として追加" : "飛ばす"}</span>
        ) : (
          <ChoiceSelect
            label={`${rowNumber}行目の重なり`}
            value={action.kind === "register" ? "add" : "skip"}
            choices={[
              { value: "add", label: "複数本として追加" },
              { value: "skip", label: "飛ばす" },
            ]}
            onChange={(v) => onChange({ duplicate: v as "add" | "skip" })}
            className="h-9 min-w-[160px] data-[size=default]:h-9"
          />
        )}
      </div>
    );
  }
  if (action.kind === "unresolved") return <span className="text-muted-foreground">—</span>;
  if (action.kind === "skip") return <span className="text-muted-foreground">{action.reason}</span>;
  const { target } = action;
  if (target.kind === "row") return <span>{target.rowNumber}行目と同じ版</span>;
  if (target.kind === "edition") {
    return (
      <div className="grid gap-1">
        <span>購入予定にある版</span>
        {target.wishlistItemId && (
          <span className="text-xs text-muted-foreground">購入予定から外します</span>
        )}
      </div>
    );
  }
  // 同じ名前の作品が選択肢に2つ以上あるときは、選ぶときに見分けられるよう、機種を付ける
  const sameNames = (title: string) => {
    const key = normalizeForSearch(title);
    return [...similarWorks, ...rowWorks].filter((w) => normalizeForSearch(w.title) === key).length;
  };
  const rowWorkLabel = (n: number) => {
    const label = `${n}行目の作品の別の版`;
    const work = rowWorks.find((w) => w.rowNumber === n);
    if (!work || sameNames(work.title) < 2) return label;
    return `${label}（${platformLabels(work.platformIds)}）`;
  };
  const workLabel = (workId: string, title: string) => {
    const label = `「${title}」の別の版`;
    if (sameNames(title) < 2) return label;
    const editions = collection.works.find((w) => w.id === workId)?.editions ?? [];
    return `${label}（${platformLabels([...new Set(editions.map((e) => e.platformId))])}）`;
  };
  const choosable = (similarWorks.length > 0 || rowWorks.length > 0) && !locked;
  return (
    <div className="grid gap-1">
      {choosable ? (
        <ChoiceSelect
          label={`${rowNumber}行目の登録先`}
          value={
            target.kind === "work"
              ? target.workId
              : target.kind === "rowWork"
                ? rowWorkChoice(target.rowNumber)
                : NEW_WORK
          }
          choices={[
            { value: NEW_WORK, label: "新しい作品" },
            ...rowWorks.map((w) => ({
              value: rowWorkChoice(w.rowNumber),
              label: rowWorkLabel(w.rowNumber),
            })),
            ...similarWorks.map((w) => ({
              value: w.workId,
              label: workLabel(w.workId, w.title),
            })),
          ]}
          onChange={(v) => onChange({ workId: v })}
          className="h-9 min-w-[180px] data-[size=default]:h-9"
        />
      ) : (
        <span>
          {target.kind === "work"
            ? workLabel(target.workId, target.title)
            : target.kind === "rowWork"
              ? rowWorkLabel(target.rowNumber)
              : "新しい作品"}
        </span>
      )}
      {crossPlatform.map((w, i) => (
        <span key={i} className="text-xs text-muted-foreground">
          {`機種違い：${platformLabels(w.platformIds)}「${w.title}」`}
        </span>
      ))}
    </div>
  );
}
