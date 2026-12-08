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
  | {
      kind: "edition";
      editionId: string;
      workTitle: string;
      /** 購入予定にだけある版に登録するとき：登録と一緒に外す購入予定（P5 の「買った」と同じ） */
      wishlistItemId?: string;
    }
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

type Work = Collection["works"][number];
type Edition = Work["editions"][number];
type SimilarWork = { workId: string; title: string };
type Entry<T> = { item: T; jan: string | null; order: number };

const push = <T>(map: Map<string, Entry<T>[]>, key: string, entry: Entry<T>) =>
  map.set(key, [...(map.get(key) ?? []), entry]);

/**
 * isSameEdition と同じ決まりで、同じ版を JAN と「機種＋比べる形のタイトル」から引く索引。
 * 行ごとに全件を比べると、件数が多いときに確認の画面が固まるため
 */
class EditionIndex<T> {
  private readonly byJan = new Map<string, Entry<T>[]>();
  private readonly byTitle = new Map<string, Entry<T>[]>();
  private readonly entryOf = new Map<T, Entry<T>>();
  private size = 0;

  constructor(private readonly keyOf: (title: string) => string) {}

  private titleKeyOf(e: EditionLike): string | null {
    const key = this.keyOf(e.title);
    return key === "" ? null : `${e.platformId}\n${key}`;
  }

  add(item: T, e: EditionLike) {
    const entry = { item, jan: e.jan, order: this.size++ };
    this.entryOf.set(item, entry);
    if (e.jan) push(this.byJan, e.jan, entry);
    const key = this.titleKeyOf(e);
    if (key) push(this.byTitle, key, entry);
  }

  /** JAN のなかった版に、後から分かった JAN を付ける。以後、JAN の違う版とは同じにならない */
  assignJan(item: T, jan: string) {
    const entry = this.entryOf.get(item);
    if (!entry || entry.jan) return;
    entry.jan = jan;
    push(this.byJan, jan, entry);
  }

  /** 同じ版を、足した順に並べる */
  find(e: EditionLike): T[] {
    const key = this.titleKeyOf(e);
    const sameTitle = key ? (this.byTitle.get(key) ?? []) : [];
    const entries = e.jan
      ? [...(this.byJan.get(e.jan) ?? []), ...sameTitle.filter((x) => !x.jan)]
      : sameTitle;
    return entries.sort((x, y) => x.order - y.order).map((x) => x.item);
  }
}

type CollectionIndex = {
  keyOf: (title: string) => string;
  editions: EditionIndex<{ work: Work; edition: Edition }>;
  similar: Map<string, SimilarWork[]>;
};

// 所持品ごとの索引。問い合わせの結果が届くたびに計画を作り直しても、作り直さない
const indexes = new WeakMap<Collection, CollectionIndex>();

function indexOf(collection: Collection): CollectionIndex {
  const cached = indexes.get(collection);
  if (cached) return cached;
  const keys = new Map<string, string>();
  const keyOf = (title: string) => {
    let key = keys.get(title);
    if (key === undefined) {
      key = titleKey(title);
      keys.set(title, key);
    }
    return key;
  };
  const editions = new EditionIndex<{ work: Work; edition: Edition }>(keyOf);
  for (const work of collection.works) {
    for (const edition of work.editions) {
      editions.add(
        { work, edition },
        { platformId: edition.platformId, jan: edition.jan, title: work.title },
      );
    }
  }
  const index = { keyOf, editions, similar: new Map<string, SimilarWork[]>() };
  indexes.set(collection, index);
  return index;
}

// 所持品の中で同じ版を探す。1本以上ある版を先に見る
function findExisting(index: CollectionIndex, resolved: ResolvedRow) {
  const matches = index.editions.find(resolved);
  return matches.find((m) => m.edition.copies.length > 0) ?? matches[0] ?? null;
}

// 似たタイトルの作品（P4 の registrationTargets の作品の候補）
function similarWorksOf(collection: Collection, index: CollectionIndex, resolved: ResolvedRow) {
  const key = `${resolved.jan ?? ""}\n${resolved.title}`;
  let works = index.similar.get(key);
  if (!works) {
    works = registrationTargets(collection, {
      kind: "soft",
      jan: resolved.jan,
      title: resolved.title,
    }).flatMap((t) => (t.kind === "work" ? [{ workId: t.workId, title: t.title }] : []));
    index.similar.set(key, works);
  }
  return works;
}

const SKIP_REASON = "飛ばす";
const DUPLICATE_REASON = "すでに持っています";

/**
 * 行ごとの登録先。同じ版を作る後の行は、最初の行の版に足す。JAN のない最初の行の版に
 * JAN のある後の行が足されるときは、その JAN で版を作る（JAN の違う後の行は別の版になる）
 */
export function planImport(
  collection: Collection,
  rows: ImportRow[],
  lookups: Record<number, LookupResult>,
  decisions: Record<number, RowDecision>,
): PlannedRow[] {
  const index = indexOf(collection);
  const wishlistItemOf = new Map((collection.wishlist ?? []).map((i) => [i.editionId, i.id]));
  // 購入予定から外す行を決めた版。外すのは同じ版になる最初の行に付ける（その行が登録できな
  // かったときは、registerPlan が同じ版に登録できた後の行で外す）
  const unwished = new Set<string>();
  // 版を作る行の、planned での位置
  const creators = new EditionIndex<number>(index.keyOf);
  const planned: PlannedRow[] = [];
  for (const row of rows) planned.push(planRow(row, planned.length));
  return planned;

  function planRow(row: ImportRow, at: number): PlannedRow {
    const lookup = lookups[row.rowNumber];
    const decision = decisions[row.rowNumber] ?? initialDecision(lookup);
    const resolved = resolveRow(row, lookup, decision.candidate);
    const base = { rowNumber: row.rowNumber, resolved, duplicate: null, similarWorks: [] };

    if (decision.candidate === "skip") {
      return { ...base, action: { kind: "skip", reason: SKIP_REASON } };
    }
    if (!resolved) return { ...base, action: { kind: "unresolved" } };

    const existing = findExisting(index, resolved);
    if (existing) {
      const editionTarget: RegisterTarget = {
        kind: "edition",
        editionId: existing.edition.id,
        workTitle: existing.work.title,
      };
      // 購入予定にだけある版（まだ1本もない）は重なりにせず、その版に登録して購入予定から外す
      if (existing.edition.copies.length === 0) {
        const wishlistItemId = wishlistItemOf.get(existing.edition.id);
        if (!wishlistItemId || unwished.has(existing.edition.id)) {
          return { ...base, action: { kind: "register", target: editionTarget } };
        }
        unwished.add(existing.edition.id);
        return {
          ...base,
          action: { kind: "register", target: { ...editionTarget, wishlistItemId } },
        };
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

    const [creator] = creators.find(resolved);
    if (creator !== undefined) {
      const creatorRow = planned[creator];
      if (resolved.jan && creatorRow.resolved && !creatorRow.resolved.jan) {
        planned[creator] = {
          ...creatorRow,
          resolved: { ...creatorRow.resolved, jan: resolved.jan },
        };
        creators.assignJan(creator, resolved.jan);
      }
      return {
        ...base,
        action: { kind: "register", target: { kind: "row", rowNumber: creatorRow.rowNumber } },
      };
    }

    const similarWorks = similarWorksOf(collection, index, resolved);
    const chosen = similarWorks.find((w) => w.workId === decision.workId);
    creators.add(at, resolved);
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
  }
}
