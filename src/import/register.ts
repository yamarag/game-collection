// 決めた登録先に、1本ずつ P4 の登録の処理で登録する
import type { CollectionApi } from "@/collection/api";
import type { ImageCodec } from "@/images/resize";
import { saveRegistration, type RegistrationDraft } from "@/register/save";
import type { RelayApi } from "@/relay/client";
import type { ImportRow } from "./mapping";
import type { PlannedRow, RegisterTarget, ResolvedRow } from "./plan";

export type RowProgress = {
  /** 登録できた本数 */
  registered: number;
  /** 登録した版。2本目からと、同じ版になる後の行はここに足す */
  editionId: string | null;
  /** 登録した版の作品。同じ作品の別の版になる後の行は、ここに版を足す */
  workId: string | null;
  error: string | null;
  /** パッケージ画像を保存できなかった */
  coverFailed: boolean;
  /** 登録と一緒に購入予定から外した */
  wishlistRemoved: boolean;
};

const EMPTY: RowProgress = {
  registered: 0,
  editionId: null,
  workId: null,
  error: null,
  coverFailed: false,
  wishlistRemoved: false,
};

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// 前の行を指す登録先（row・rowWork）を、登録した版・作品の ID に直したもの
type ReadyTarget =
  Extract<RegisterTarget, { kind: "work" | "new" }> | { kind: "edition"; editionId: string };

// saveRegistration の登録先（登録画面の候補の形）。登録に使うのは ID だけ
function draftTarget(target: ReadyTarget, resolved: ResolvedRow) {
  switch (target.kind) {
    case "edition":
      return {
        kind: "edition" as const,
        editionId: target.editionId,
        workTitle: resolved.title,
        platformId: resolved.platformId,
        copies: 0,
        wishlisted: false,
      };
    case "work":
      return { kind: "work" as const, workId: target.workId, title: target.title, score: 1 };
    default:
      return { kind: "new" as const };
  }
}

/**
 * 登録する行を順に、残りの本数ぶん1本ずつ登録する。1本目は決めた登録先、2本目からは
 * その版に足す。失敗した行は error を入れて次の行へ進む。signal が中断されたら次の1本の前で止まる
 */
export async function registerPlan(opts: {
  api: CollectionApi;
  relay: RelayApi | null;
  codec?: ImageCodec;
  plan: PlannedRow[];
  rows: ImportRow[];
  progress: Record<number, RowProgress>;
  signal: AbortSignal;
  onProgress: (rowNumber: number, progress: RowProgress) => void;
}): Promise<void> {
  const current: Record<number, RowProgress> = { ...opts.progress };
  const rowsByNumber = new Map(opts.rows.map((r) => [r.rowNumber, r]));
  const report = (rowNumber: number, progress: RowProgress) => {
    current[rowNumber] = progress;
    opts.onProgress(rowNumber, progress);
  };

  // 登録した版と作品の ID を受け取るため、P4 の登録の処理に渡す API を包む
  type Saved = { workId: string; editionId: string };
  let saved: Saved | null;
  const api: CollectionApi = {
    ...opts.api,
    registerSoftware: async (input) => {
      const result = await opts.api.registerSoftware(input);
      saved = result;
      return result;
    },
    registerPurchase: async (wishlistItemId, input) => {
      const result = await opts.api.registerPurchase(wishlistItemId, input);
      saved = result;
      return result;
    },
  };

  // 外す購入予定（版ごと）。計画では最初の行に付くが、その行が失敗しても同じ版に登録できた
  // 行で外せるよう、実際に最初に登録できた1本で外す。やり直しでは、もう外したものを除く
  const toUnwish = new Map<string, string>();
  for (const { action } of opts.plan) {
    if (action.kind === "register" && action.target.kind === "edition") {
      const { editionId, wishlistItemId } = action.target;
      if (wishlistItemId) toUnwish.set(editionId, wishlistItemId);
    }
  }
  for (const p of Object.values(current)) {
    if (p.wishlistRemoved && p.editionId) toUnwish.delete(p.editionId);
  }

  for (const planned of opts.plan) {
    const row = rowsByNumber.get(planned.rowNumber);
    const { action, resolved } = planned;
    if (action.kind !== "register" || !row || !resolved) continue;

    let progress: RowProgress = { ...(current[row.rowNumber] ?? EMPTY), error: null };
    while (progress.registered < row.count) {
      if (opts.signal.aborted) return;
      let target: ReadyTarget;
      if (progress.editionId) {
        target = { kind: "edition", editionId: progress.editionId };
      } else if (action.target.kind === "row" || action.target.kind === "rowWork") {
        const { kind, rowNumber } = action.target;
        const earlier = current[rowNumber];
        if (!earlier?.editionId || !earlier.workId) {
          report(row.rowNumber, {
            ...progress,
            error: `${rowNumber}行目が登録できなかったため登録できません`,
          });
          break;
        }
        target =
          kind === "row"
            ? { kind: "edition", editionId: earlier.editionId }
            : { kind: "work", workId: earlier.workId, title: resolved.title };
      } else {
        target = action.target;
      }

      const wishlistItemId = target.kind === "edition" ? toUnwish.get(target.editionId) : undefined;
      const draft: RegistrationDraft = {
        kind: "soft",
        target: draftTarget(target, resolved),
        title: resolved.title,
        edition: {
          platformId: resolved.platformId,
          editionName: resolved.editionName,
          jan: resolved.jan,
        },
        copy: {
          format: "package",
          condition: row.condition,
          hasBox: row.hasBox,
          hasManual: row.hasManual,
          memo: row.memo,
        },
        source: resolved.source,
        sourceRef: resolved.sourceRef,
        cover: resolved.imageUrl ? { kind: "url", url: resolved.imageUrl } : null,
        photos: [],
        ...(wishlistItemId ? { wishlistItemId } : {}),
      };
      try {
        saved = null as Saved | null;
        const result = await saveRegistration({ api, relay: opts.relay, codec: opts.codec }, draft);
        if (target.kind === "edition") toUnwish.delete(target.editionId);
        progress = {
          registered: progress.registered + 1,
          editionId: saved?.editionId ?? progress.editionId,
          workId: saved?.workId ?? progress.workId,
          error: null,
          coverFailed: progress.coverFailed || result.coverFailed,
          wishlistRemoved: progress.wishlistRemoved || wishlistItemId !== undefined,
        };
        report(row.rowNumber, progress);
      } catch (error) {
        report(row.rowNumber, { ...progress, error: reason(error) });
        break;
      }
    }
  }
}
