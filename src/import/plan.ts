// 取り込む行ごとに、登録する内容と登録先を決める
import type { SourceId } from "../../relay/src/api-types";
import type { Collection } from "@/collection/types";
import { cleanWorkTitle, registrationTargets, titleKey } from "@/register/matching";
import type { LookupResult } from "./lookup";
import type { ImportRow } from "./mapping";

/** 候補の番号、CSV の内容で登録、飛ばす、未選択 */
export type CandidateChoice = number | "csv" | "skip" | null;

export type RowDecision = {
  candidate: CandidateChoice;
  /** すでに持っている版と重なるとき：複数本として追加するか、飛ばすか */
  duplicate: "add" | "skip";
  /** 似たタイトルの作品の別の版として追加する先。null は新しい作品 */
  workId: string | null;
};

export type ResolvedRow = {
  title: string;
  platformId: string;
  jan: string | null;
  source: SourceId | "manual";
  sourceRef: string | null;
  imageUrl: string | null;
};

export type RegisterTarget =
  | { kind: "edition"; editionId: string; workTitle: string }
  | { kind: "work"; workId: string; title: string }
  | { kind: "new" }
  /** ファイルの中の前の行が作る版に足す */
  | { kind: "row"; rowNumber: number };

export type PlannedRow = {
  rowNumber: number;
  resolved: ResolvedRow | null;
  action:
    | { kind: "unresolved" }
    | { kind: "skip"; reason: string }
    | { kind: "register"; target: RegisterTarget };
  duplicate: { editionId: string; workTitle: string; copies: number } | null;
  similarWorks: { workId: string; title: string }[];
};

/** 問い合わせの結果から決める初期値。found は最初の候補、multiple は未選択、ほかは CSV の内容 */
export function initialDecision(lookup: LookupResult | undefined): RowDecision {
  const candidate: CandidateChoice =
    lookup?.status === "found" ? 0 : lookup?.status === "multiple" ? null : "csv";
  return { candidate, duplicate: "skip", workId: null };
}

/** 登録する作品のタイトル・機種・JAN・取得元・画像。未選択と飛ばすは null */
export function resolveRow(
  row: ImportRow,
  lookup: LookupResult | undefined,
  choice: CandidateChoice,
): ResolvedRow | null {
  if (choice === null || choice === "skip") return null;
  if (choice === "csv") {
    return {
      title: row.title,
      platformId: row.platformId,
      jan: row.jan,
      source: "manual",
      sourceRef: null,
      imageUrl: null,
    };
  }
  const candidates = lookup && "candidates" in lookup ? lookup.candidates : [];
  const c = candidates[choice];
  if (!c) return null;
  return {
    title: cleanWorkTitle(c.title),
    platformId: row.platformId,
    jan: c.jan ?? row.jan,
    source: c.source,
    sourceRef: c.sourceRef,
    imageUrl: c.imageUrl,
  };
}

type EditionLike = { platformId: string; jan: string | null; title: string };

/**
 * 同じ版か。JAN が両方あれば JAN で比べる。どちらかになければ、同じ機種で、
 * 比べる形のタイトル（機種の語・かっこ書き・版の語を除く）が同じとき
 */
export function isSameEdition(a: EditionLike, b: EditionLike): boolean {
  if (a.jan && b.jan) return a.jan === b.jan;
  if (a.platformId !== b.platformId) return false;
  const key = titleKey(a.title);
  return key !== "" && key === titleKey(b.title);
}

// 所持品の中で同じ版を探す。1本以上ある版を先に見る
function findExisting(collection: Collection, resolved: ResolvedRow) {
  const matches = collection.works.flatMap((work) =>
    work.editions
      .filter((e) =>
        isSameEdition({ platformId: e.platformId, jan: e.jan, title: work.title }, resolved),
      )
      .map((edition) => ({ work, edition })),
  );
  return matches.find((m) => m.edition.copies.length > 0) ?? matches[0] ?? null;
}

const SKIP_REASON = "飛ばす";
const DUPLICATE_REASON = "すでに持っています";

/** 行ごとの登録先。同じ版を作る後の行は、最初の行の版に足す */
export function planImport(
  collection: Collection,
  rows: ImportRow[],
  lookups: Record<number, LookupResult>,
  decisions: Record<number, RowDecision>,
): PlannedRow[] {
  const creators: { rowNumber: number; resolved: ResolvedRow }[] = [];

  return rows.map((row): PlannedRow => {
    const lookup = lookups[row.rowNumber];
    const decision = decisions[row.rowNumber] ?? initialDecision(lookup);
    const resolved = resolveRow(row, lookup, decision.candidate);
    const base = { rowNumber: row.rowNumber, resolved, duplicate: null, similarWorks: [] };

    if (decision.candidate === "skip") {
      return { ...base, action: { kind: "skip", reason: SKIP_REASON } };
    }
    if (!resolved) return { ...base, action: { kind: "unresolved" } };

    const existing = findExisting(collection, resolved);
    if (existing) {
      const editionTarget: RegisterTarget = {
        kind: "edition",
        editionId: existing.edition.id,
        workTitle: existing.work.title,
      };
      // 購入予定にだけある版（まだ1本もない）は重なりにせず、その版に登録する
      if (existing.edition.copies.length === 0) {
        return { ...base, action: { kind: "register", target: editionTarget } };
      }
      const duplicate = {
        editionId: existing.edition.id,
        workTitle: existing.work.title,
        copies: existing.edition.copies.length,
      };
      return {
        ...base,
        duplicate,
        action:
          decision.duplicate === "add"
            ? { kind: "register", target: editionTarget }
            : { kind: "skip", reason: DUPLICATE_REASON },
      };
    }

    const creator = creators.find((c) => isSameEdition(c.resolved, resolved));
    if (creator) {
      return {
        ...base,
        action: { kind: "register", target: { kind: "row", rowNumber: creator.rowNumber } },
      };
    }

    const similarWorks = registrationTargets(collection, {
      kind: "soft",
      jan: resolved.jan,
      title: resolved.title,
    }).flatMap((t) => (t.kind === "work" ? [{ workId: t.workId, title: t.title }] : []));
    const chosen = similarWorks.find((w) => w.workId === decision.workId);
    creators.push({ rowNumber: row.rowNumber, resolved });
    return {
      ...base,
      similarWorks,
      action: {
        kind: "register",
        target: chosen
          ? { kind: "work", workId: chosen.workId, title: chosen.title }
          : { kind: "new" },
      },
    };
  });
}
