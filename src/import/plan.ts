// 取り込む行ごとに、登録する内容と登録先を決める
import type { SourceId } from "../../relay/src/api-types";
import type { Collection } from "@/collection/types";
import {
  editionKey,
  registrationTargets,
  splitEdition,
  splitProductTitle,
  titleKey,
  workKey,
} from "@/register/matching";
import type { LookupResult } from "./lookup";
import type { ImportRow } from "./mapping";

/** 候補の番号、CSV の内容で登録、飛ばす、未選択 */
export type CandidateChoice = number | "csv" | "skip" | null;

/** RowDecision の workId で、新しい作品にすると選んだ印 */
export const NEW_WORK = "new";

export type RowDecision = {
  candidate: CandidateChoice;
  /** すでに持っている版と重なるとき：複数本として追加するか、飛ばすか */
  duplicate: "add" | "skip";
  /**
   * 別の版として追加する先の作品。null は自動：同じ名前の作品（登録済みか、前の行が作るもの）が
   * あればその別の版、なければ新しい作品（planImport）。NEW_WORK は新しい作品にすると選んだもの。
   * 前の行が作る作品を選んだときは rowWorkChoice の値
   */
  workId: string | null;
};

/** RowDecision の workId で、前の行が作る作品を選んだ印 */
export const rowWorkChoice = (rowNumber: number) => `row:${rowNumber}`;

export type ResolvedRow = {
  title: string;
  platformId: string;
  editionName: string | null;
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
  | { kind: "row"; rowNumber: number }
  /** ファイルの中の前の行が作る作品の、別の版にする */
  | { kind: "rowWork"; rowNumber: number };

export type RowWork = { rowNumber: number; title: string; platformIds: string[] };

export type PlannedRow = {
  rowNumber: number;
  resolved: ResolvedRow | null;
  action:
    | { kind: "unresolved" }
    | { kind: "skip"; reason: string }
    | { kind: "register"; target: RegisterTarget };
  duplicate: { editionId: string; workTitle: string; copies: number } | null;
  /** 別の版として追加できる登録済みの作品。同じ名前の作品を先頭に出す（同じ機種、別の機種の順） */
  similarWorks: { workId: string; title: string }[];
  /** 自動の登録先になる、同じ名前の作品を作る前の行。登録済みの作品を使うときは null */
  sameWorkRow: number | null;
  /**
   * 別の版として追加できる、前の行が作る同じ名前の作品。行番号はその作品の最初の行、機種は
   * その作品に入る前の行の機種。登録済みの同じ機種の作品があるときは出さない
   */
  rowWorks: RowWork[];
  /**
   * 同じ名前で機種が違う作品。初期値の決め手になる行にだけ入れる。中身の違う作品かもしれない
   * ので、確認の画面で見直せるようにする（登録先を変えても残す）
   */
  crossPlatform: { title: string; platformIds: string[] }[];
};

/** 問い合わせの結果から決める初期値。found は最初の候補、multiple は未選択、ほかは CSV の内容 */
export function initialDecision(lookup: LookupResult | undefined): RowDecision {
  const candidate: CandidateChoice =
    lookup?.status === "found" ? 0 : lookup?.status === "multiple" ? null : "csv";
  return { candidate, duplicate: "skip", workId: null };
}

/**
 * CSV の内容で登録するとき、CSV のタイトルから機種の語を除いたか。
 * 確認の画面で、書いたタイトルと作品名が違う理由を出すのに使う
 */
export function csvTitleCleaned(title: string): boolean {
  // 除くときに空白もそろえるので、空白の違いだけでは除いたことにしない
  const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
  return tidy(splitProductTitle(title).title) !== tidy(splitEdition(title).title);
}

/**
 * 登録する作品のタイトル・機種・版の名前・JAN・取得元・画像。未選択と飛ばすは null。
 * 版の名前は候補のもの。なければ CSV のタイトルに書いてあるもの。
 * CSV の内容で登録するときも、候補と同じく作品名から機種の語を除く（作品は機種をまたぐため）
 */
export function resolveRow(
  row: ImportRow,
  lookup: LookupResult | undefined,
  choice: CandidateChoice,
): ResolvedRow | null {
  if (choice === null || choice === "skip") return null;
  if (choice === "csv") {
    return {
      ...splitProductTitle(row.title),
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
  const product = splitProductTitle(c.title);
  return {
    title: product.title,
    platformId: row.platformId,
    editionName: product.editionName ?? splitProductTitle(row.title).editionName,
    jan: c.jan ?? row.jan,
    source: c.source,
    sourceRef: c.sourceRef,
    imageUrl: c.imageUrl,
  };
}

type EditionLike = {
  platformId: string;
  jan: string | null;
  title: string;
  /** なければ、title に付いている版の目印を使う */
  editionName?: string | null;
};

const editionKeyOf = (e: EditionLike) =>
  editionKey(e.editionName ?? splitProductTitle(e.title).editionName);

/**
 * 同じ版か。JAN が両方あれば JAN で比べる。どちらかになければ、同じ機種で、
 * 比べる形のタイトル（機種の語・かっこ書き・版の語を除く）と版の名前が同じとき
 */
export function isSameEdition(a: EditionLike, b: EditionLike): boolean {
  if (a.jan && b.jan) return a.jan === b.jan;
  if (a.platformId !== b.platformId) return false;
  const key = titleKey(a.title);
  return key !== "" && key === titleKey(b.title) && editionKeyOf(a) === editionKeyOf(b);
}

type Work = Collection["works"][number];
type Edition = Work["editions"][number];
type SimilarWork = { workId: string; title: string };
type Entry<T> = { item: T; jan: string | null; order: number };

const push = <T>(map: Map<string, Entry<T>[]>, key: string, entry: Entry<T>) =>
  map.set(key, [...(map.get(key) ?? []), entry]);

/**
 * isSameEdition と同じ決まりで、同じ版を JAN と「機種＋比べる形のタイトル＋版の名前」から引く索引。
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
    return key === "" ? null : `${e.platformId}\n${key}\n${editionKeyOf(e)}`;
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

/** 版の目印を除いた作品名が同じ作品を引く索引。先に足したものから返す */
class SameWorkIndex<T> {
  private readonly byKey = new Map<string, { platformId: string; item: T }[]>();

  add(item: T, e: EditionLike) {
    const key = workKey(e.title);
    this.byKey.set(key, [...(this.byKey.get(key) ?? []), { platformId: e.platformId, item }]);
  }

  /**
   * samePlatform は同じ機種の最初の作品、others は別の機種の版がある作品、all は同じ名前の
   * すべて（足した順）
   */
  find(e: EditionLike): { samePlatform: T | undefined; others: T[]; all: T[] } {
    const entries = this.byKey.get(workKey(e.title)) ?? [];
    const others = entries.filter((x) => x.platformId !== e.platformId).map((x) => x.item);
    return {
      samePlatform: entries.find((x) => x.platformId === e.platformId)?.item,
      others: [...new Set(others)],
      all: [...new Set(entries.map((x) => x.item))],
    };
  }
}

type RegisteredWork = SimilarWork & { platformIds: string[] };

type CollectionIndex = {
  keyOf: (title: string) => string;
  editions: EditionIndex<{ work: Work; edition: Edition }>;
  sameWorks: SameWorkIndex<RegisteredWork>;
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
  const sameWorks = new SameWorkIndex<RegisteredWork>();
  for (const work of collection.works) {
    const platformIds = [...new Set(work.editions.map((e) => e.platformId))];
    const registered = { workId: work.id, title: work.title, platformIds };
    for (const edition of work.editions) {
      const { platformId, jan, editionName } = edition;
      const like: EditionLike = { platformId, jan, editionName, title: work.title };
      editions.add({ work, edition }, like);
      sameWorks.add(registered, like);
    }
  }
  const index = { keyOf, editions, sameWorks, similar: new Map<string, SimilarWork[]>() };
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
 * JAN のある後の行が足されるときは、その JAN で版を作る（JAN の違う後の行は別の版になる）。
 * 作品名が同じ別の版（通常版と限定版、別の機種の版）は、選び直さなければ1つの作品にまとめる。
 * まとめる相手は、登録済みの同じ機種、前の行の同じ機種、登録済みの別の機種、前の行の別の機種の順に探す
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
  // 版を作る行
  const workRows = new SameWorkIndex<{ rowNumber: number; platformId: string }>();
  // 版を作る行が入る作品。登録済みの作品は w:ID、新しい作品はそれを作る行の r:行番号
  const workOfRow = new Map<number, { key: string; title: string; workId?: string }>();
  const planned: PlannedRow[] = [];
  for (const row of rows) planned.push(planRow(row, planned.length));
  return planned;

  function planRow(row: ImportRow, at: number): PlannedRow {
    const lookup = lookups[row.rowNumber];
    const decision = decisions[row.rowNumber] ?? initialDecision(lookup);
    const resolved = resolveRow(row, lookup, decision.candidate);
    const base = {
      rowNumber: row.rowNumber,
      resolved,
      duplicate: null,
      similarWorks: [],
      sameWorkRow: null,
      rowWorks: [],
      crossPlatform: [],
    };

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

    const registered = index.sameWorks.find(resolved);
    const earlier = workRows.find(resolved);
    creators.add(at, resolved);
    workRows.add({ rowNumber: row.rowNumber, platformId: resolved.platformId }, resolved);

    const { samePlatform } = registered;
    const sameNames = new Map(
      [...(samePlatform ? [samePlatform] : []), ...registered.others].map(({ workId, title }) => [
        workId,
        { workId, title },
      ]),
    );
    const similarWorks = [
      ...sameNames.values(),
      ...similarWorksOf(collection, index, resolved).filter((w) => !sameNames.has(w.workId)),
    ];

    // 前の行が作る同じ名前の作品。同じ作品に入る行は1つにまとめ、最初の行の番号で指す
    const groups = new Map<string, RowWork & { workId?: string }>();
    for (const { rowNumber, platformId } of earlier.all) {
      const work = workOfRow.get(rowNumber);
      if (!work) continue;
      const group = groups.get(work.key);
      if (!group) {
        groups.set(work.key, {
          rowNumber,
          title: work.title,
          platformIds: [platformId],
          workId: work.workId,
        });
      } else if (!group.platformIds.includes(platformId)) {
        group.platformIds.push(platformId);
      }
    }
    const groupOf = (rowNumber: number) => {
      const work = workOfRow.get(rowNumber);
      return work ? groups.get(work.key) : undefined;
    };

    // 同じ機種の相手がいれば、別の機種の作品は見ない
    const sameGroup = samePlatform
      ? undefined
      : earlier.samePlatform && groupOf(earlier.samePlatform.rowNumber);
    const decided = samePlatform !== undefined || sameGroup !== undefined;
    // 別の機種の相手：登録済みの作品と、それ以外の作品に入る前の行
    const registeredKeys = new Set(registered.others.map((w) => `w:${w.workId}`));
    const otherGroups = decided
      ? []
      : [...groups.entries()].filter(([key]) => !registeredKeys.has(key)).map(([, g]) => g);
    const otherWorks = decided ? [] : registered.others;
    const crossPlatform = [
      ...otherWorks.map(({ title, platformIds }) => ({ title, platformIds })),
      ...otherGroups.map(({ title, platformIds }) => ({ title, platformIds })),
    ];
    // 同じ名前の作品が2つ以上あれば、分けて登録したもの（持ち主が分けた行を含む）なので、自動ではまとめない
    const single = crossPlatform.length === 1;
    // 同じ機種の前の行が登録済みの作品に入るなら、その作品として指す（前の行の登録の成否によらない）
    const sameRegistered =
      sameGroup?.workId === undefined
        ? undefined
        : similarWorks.find((w) => w.workId === sameGroup.workId);
    const autoWork = samePlatform ?? sameRegistered ?? (single ? otherWorks[0] : undefined);
    const autoGroup = sameRegistered
      ? undefined
      : (sameGroup ?? (single ? otherGroups[0] : undefined));

    // 選べる前の行の作品。登録済みの作品として選べるものは、自動の登録先でなければ出さない
    const rowWorks = samePlatform
      ? []
      : [...groups.values()]
          .filter(
            (g) =>
              g === autoGroup ||
              g.workId === undefined ||
              !similarWorks.some((w) => w.workId === g.workId),
          )
          .map(({ rowNumber, title, platformIds }) => ({ rowNumber, title, platformIds }));

    // 選んだ作品が候補にもうなければ（候補を変えたときなど）、自動の登録先に戻す
    const chosenRow = rowWorks.find((g) => rowWorkChoice(g.rowNumber) === decision.workId);
    const chosenWork = similarWorks.find((w) => w.workId === decision.workId);
    const target: RegisterTarget =
      decision.workId === NEW_WORK
        ? { kind: "new" }
        : chosenRow
          ? { kind: "rowWork", rowNumber: chosenRow.rowNumber }
          : chosenWork
            ? { kind: "work", workId: chosenWork.workId, title: chosenWork.title }
            : autoWork
              ? { kind: "work", workId: autoWork.workId, title: autoWork.title }
              : autoGroup
                ? { kind: "rowWork", rowNumber: autoGroup.rowNumber }
                : { kind: "new" };

    workOfRow.set(
      row.rowNumber,
      target.kind === "work"
        ? { key: `w:${target.workId}`, title: target.title, workId: target.workId }
        : target.kind === "rowWork"
          ? workOfRow.get(target.rowNumber)!
          : { key: `r:${row.rowNumber}`, title: resolved.title },
    );
    return {
      ...base,
      similarWorks,
      sameWorkRow: autoWork ? null : (autoGroup?.rowNumber ?? null),
      rowWorks,
      crossPlatform,
      action: { kind: "register", target },
    };
  }
}
