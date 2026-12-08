import type { Dispatch, ReactNode } from "react";
import type { Condition, Platform } from "@/collection/types";
import { PlatformBadge } from "@/components/collection/PlatformBadge";
import { Button } from "@/components/ui/button";
import {
  buildRows,
  distinctValues,
  FIELD_LABELS,
  IMPORT_FIELDS,
  mappingReady,
  valueOf,
  type ImportField,
  type MappingOptions,
} from "@/import/mapping";
import type { ImportAction, ImportState } from "@/import/session";
import { CONDITION_LABELS } from "@/lib/condition";
import { ChoiceSelect, type Choice } from "./ChoiceSelect";

type MappingState = Extract<ImportState, { step: "mapping" }>;

const NONE = "none";
const SKIP = "skip";
const DEFAULT = "default";
const PREVIEW_ROWS = 5;
const CONDITIONS: Condition[] = [5, 4, 3, 2, 1];
const FLAG_CHOICES: Choice[] = [
  { value: "yes", label: "あり" },
  { value: "no", label: "なし" },
];
const flagText = (v: boolean) => (v ? "あり" : "なし");
const valueText = (v: string) => (v === "" ? "（空）" : v);

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <div>
        <h3 className="text-[17px] font-medium">{title}</h3>
        {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

// 2段目：列と値を対応づける
export function MappingStep({
  state,
  platforms,
  dispatch,
  onStart,
  onBack,
}: {
  state: MappingState;
  platforms: Platform[];
  dispatch: Dispatch<ImportAction>;
  onStart: () => void;
  onBack: () => void;
}) {
  const { header, records, options } = state;
  const { columns } = options;
  const setOptions = (next: Partial<MappingOptions>) =>
    dispatch({ type: "options", options: { ...options, ...next } });
  const sorted = [...platforms].sort((a, b) => a.sortOrder - b.sortOrder);
  const platformChoices: Choice[] = sorted.map((p) => ({ value: p.id, label: p.name }));
  const columnChoices: Choice[] = [
    { value: NONE, label: "なし" },
    ...header.map((h, i) => ({ value: String(i), label: h || `${i + 1}列目` })),
  ];
  const countOf = (column: number, value: string) =>
    records.filter((r) => (r[column] ?? "").trim() === value).length;

  const preview = buildRows(
    records.slice(0, PREVIEW_ROWS),
    options,
    state.rowNumbers.slice(0, PREVIEW_ROWS),
  );
  const platformById = new Map(platforms.map((p) => [p.id, p]));
  const ready = mappingReady(options, records);

  const flagSection = (field: "box" | "manual") => {
    const column = columns[field];
    if (column === null) return null;
    const defaultLabel = `初期値（${flagText(field === "box" ? options.defaults.hasBox : options.defaults.hasManual)}）`;
    return (
      <Section key={field} title={`${FIELD_LABELS[field]}の値`}>
        <ValueTable>
          {distinctValues(records, column).map((value) => {
            const mapped = valueOf(options.flagValues[field], value);
            const table = options.flagValues[field];
            // 初期値を選んだら、その値を対応表から外す
            const nextTable = (v: string) =>
              v === DEFAULT
                ? Object.fromEntries(Object.entries(table).filter(([k]) => k !== value))
                : { ...table, [value]: v === "yes" };
            return (
              <ValueRow key={value} value={value} count={countOf(column, value)}>
                <ChoiceSelect
                  label={`「${valueText(value)}」の${FIELD_LABELS[field]}`}
                  value={mapped === undefined ? DEFAULT : mapped ? "yes" : "no"}
                  choices={[{ value: DEFAULT, label: defaultLabel }, ...FLAG_CHOICES]}
                  onChange={(v) =>
                    setOptions({ flagValues: { ...options.flagValues, [field]: nextTable(v) } })
                  }
                />
              </ValueRow>
            );
          })}
        </ValueTable>
      </Section>
    );
  };

  return (
    <div className="grid gap-8">
      <Section
        title="列の対応づけ"
        note={`${state.fileName}（${records.length}行）。ない項目は「なし」のままで構いません。タイトルの列は必ず選んでください。`}
      >
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 max-[600px]:grid-cols-1">
          {IMPORT_FIELDS.map((field: ImportField) => (
            <div key={field} className="grid grid-cols-[72px_1fr] items-center gap-3">
              <span className="text-[15px]">{FIELD_LABELS[field]}</span>
              <ChoiceSelect
                label={`${FIELD_LABELS[field]}の列`}
                value={columns[field] === null ? NONE : String(columns[field])}
                choices={columnChoices}
                onChange={(v) =>
                  dispatch({
                    type: "column",
                    field,
                    column: v === NONE ? null : Number(v),
                    platforms,
                  })
                }
              />
            </div>
          ))}
        </div>
      </Section>

      {columns.platform !== null ? (
        <Section title="機種の値" note="列に出てくる値ごとに、どの機種かを選んでください。">
          <ValueTable>
            {distinctValues(records, columns.platform).map((value) => (
              <ValueRow key={value} value={value} count={countOf(columns.platform!, value)}>
                <ChoiceSelect
                  label={`「${valueText(value)}」の機種`}
                  value={
                    Object.hasOwn(options.platformValues, value)
                      ? (options.platformValues[value] ?? SKIP)
                      : undefined
                  }
                  choices={[...platformChoices, { value: SKIP, label: "この値の行は取り込まない" }]}
                  onChange={(v) =>
                    setOptions({
                      platformValues: { ...options.platformValues, [value]: v === SKIP ? null : v },
                    })
                  }
                />
              </ValueRow>
            ))}
          </ValueTable>
        </Section>
      ) : (
        <Section title="機種" note="機種の列がないので、すべての行に同じ機種を使います。">
          <ChoiceSelect
            label="すべての行の機種"
            value={options.defaultPlatformId ?? undefined}
            choices={platformChoices}
            onChange={(v) => setOptions({ defaultPlatformId: v })}
            className="max-w-[320px]"
          />
        </Section>
      )}

      {flagSection("box")}
      {flagSection("manual")}

      <Section
        title="初期値"
        note="列がないときや、値が空・読めないときに使います。取り込みはすべてパッケージ版です。"
      >
        <div className="grid grid-cols-3 gap-4 max-[600px]:grid-cols-1">
          <label className="grid gap-1.5 text-[13px] text-muted-foreground">
            状態
            <ChoiceSelect
              label="状態の初期値"
              value={String(options.defaults.condition)}
              choices={CONDITIONS.map((c) => ({
                value: String(c),
                label: `${c} ${CONDITION_LABELS[c]}`,
              }))}
              onChange={(v) =>
                setOptions({ defaults: { ...options.defaults, condition: Number(v) as Condition } })
              }
            />
          </label>
          <label className="grid gap-1.5 text-[13px] text-muted-foreground">
            箱
            <ChoiceSelect
              label="箱の初期値"
              value={options.defaults.hasBox ? "yes" : "no"}
              choices={FLAG_CHOICES}
              onChange={(v) =>
                setOptions({ defaults: { ...options.defaults, hasBox: v === "yes" } })
              }
            />
          </label>
          <label className="grid gap-1.5 text-[13px] text-muted-foreground">
            説明書
            <ChoiceSelect
              label="説明書の初期値"
              value={options.defaults.hasManual ? "yes" : "no"}
              choices={FLAG_CHOICES}
              onChange={(v) =>
                setOptions({ defaults: { ...options.defaults, hasManual: v === "yes" } })
              }
            />
          </label>
        </div>
      </Section>

      <Section title="見本" note={`先頭${PREVIEW_ROWS}行を、今の対応づけで読んだ内容です。`}>
        <div className="overflow-x-auto rounded-[12px] border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-[13px] text-muted-foreground">
              <tr>
                {["行", "タイトル", "機種", "状態", "箱", "説明書", "本数", "メモ"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-normal whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((r) => {
                const platform = platformById.get(r.platformId);
                return (
                  <tr key={r.rowNumber} className="border-t">
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.rowNumber}</td>
                    <td className="px-3 py-2">{r.title}</td>
                    <td className="px-3 py-2">
                      {platform && <PlatformBadge platform={platform} />}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.condition} {CONDITION_LABELS[r.condition]}
                    </td>
                    <td className="px-3 py-2">{flagText(r.hasBox)}</td>
                    <td className="px-3 py-2">{flagText(r.hasManual)}</td>
                    <td className="px-3 py-2 tabular-nums">{r.count}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.memo}</td>
                  </tr>
                );
              })}
              {preview.rejected.map((r) => (
                <tr key={r.rowNumber} className="border-t text-muted-foreground">
                  <td className="px-3 py-2 tabular-nums">{r.rowNumber}</td>
                  <td className="px-3 py-2">{r.title}</td>
                  <td colSpan={6} className="px-3 py-2">
                    取り込まない：{r.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-3">
        <Button className="h-11 rounded-[10px] px-5" disabled={!ready} onClick={onStart}>
          問い合わせを始める
        </Button>
        <Button variant="outline" className="h-11 rounded-[10px] px-5" onClick={onBack}>
          ファイルを選び直す
        </Button>
        {!ready && (
          <span className="text-sm text-muted-foreground">
            {columns.title === null
              ? "タイトルの列を選んでください"
              : "機種を選んでいない値があります"}
          </span>
        )}
      </div>
    </div>
  );
}

function ValueTable({ children }: { children: ReactNode }) {
  return <ul className="grid gap-2">{children}</ul>;
}

function ValueRow({
  value,
  count,
  children,
}: {
  value: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,280px)] items-center gap-3 max-[600px]:grid-cols-[minmax(0,1fr)_56px]">
      <span className={value === "" ? "text-muted-foreground" : ""}>{valueText(value)}</span>
      <span className="text-right text-sm tabular-nums text-muted-foreground">{count}行</span>
      <div className="max-[600px]:col-span-2">{children}</div>
    </li>
  );
}
