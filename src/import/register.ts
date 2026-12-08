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
  error: string | null;
  /** パッケージ画像を保存できなかった */
  coverFailed: boolean;
  /** 登録と一緒に購入予定から外した */
  wishlistRemoved: boolean;
};

const EMPTY: RowProgress = {
  registered: 0,
  editionId: null,
  error: null,
  coverFailed: false,
  wishlistRemoved: false,
};

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// saveRegistration の登録先（登録画面の候補の形）。登録に使うのは ID だけ
function draftTarget(
  target: RegisterTarget | { kind: "edition"; editionId: string },
  resolved: ResolvedRow,
) {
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

  // 登録した版の ID を受け取るため、P4 の登録の処理に渡す API を包む
  let createdEditionId: string | null;
  const api: CollectionApi = {
    ...opts.api,
    registerSoftware: async (input) => {
      const result = await opts.api.registerSoftware(input);
      createdEditionId = result.editionId;
      return result;
    },
    registerPurchase: async (wishlistItemId, input) => {
      const result = await opts.api.registerPurchase(wishlistItemId, input);
      createdEditionId = result.editionId;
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
      let target: RegisterTarget | { kind: "edition"; editionId: string } = action.target;
      if (progress.editionId) {
        target = { kind: "edition", editionId: progress.editionId };
      } else if (target.kind === "row") {
        const editionId = current[target.rowNumber]?.editionId;
        if (!editionId) {
          report(row.rowNumber, {
            ...progress,
            error: `${target.rowNumber}行目が登録できなかったため登録できません`,
          });
          break;
        }
        target = { kind: "edition", editionId };
      }

      const wishlistItemId = target.kind === "edition" ? toUnwish.get(target.editionId) : undefined;
      const draft: RegistrationDraft = {
        kind: "soft",
        target: draftTarget(target, resolved),
        title: resolved.title,
        edition: { platformId: resolved.platformId, editionName: null, jan: resolved.jan },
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
        createdEditionId = null;
        const result = await saveRegistration({ api, relay: opts.relay, codec: opts.codec }, draft);
        if (target.kind === "edition") toUnwish.delete(target.editionId);
        progress = {
          registered: progress.registered + 1,
          editionId: createdEditionId ?? progress.editionId,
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
