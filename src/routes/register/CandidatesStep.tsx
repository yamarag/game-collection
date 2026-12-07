import { useId } from "react";
import type { Candidate, SourceId } from "../../../relay/src/api-types";
import { Button } from "@/components/ui/button";
import { ATTEMPT_LABELS, SOURCE_LABELS, SOURCES } from "@/register/labels";
import { SourceCredits } from "@/register/SourceCredits";
import type { CandidatesState } from "@/register/state";
import type { LookupRequest } from "@/relay/client";
import { CandidateImage } from "./CandidateImage";

const SMALL = "h-10 rounded-[10px] px-4 font-normal";

export function CandidatesStep({
  state,
  onSearch,
  onChoose,
  onBack,
  verb = "登録",
}: {
  state: CandidatesState;
  onSearch: (query: LookupRequest) => void;
  onChoose: (candidate: Candidate | null) => void;
  onBack: () => void;
  /** 購入予定の追加では「追加」 */
  verb?: "登録" | "追加";
}) {
  const othersId = useId();
  const { query, response, error, loading } = state;
  const isJan = "jan" in query;
  const misses = (response?.attempts ?? []).filter((a) => a.status !== "found");
  const retryWith = (source: SourceId) => onSearch({ ...query, sources: [source] });

  return (
    <div className="grid gap-5">
      <p className="text-[15px]">
        {isJan ? (
          <>
            JAN <span className="tabular-nums">{query.jan}</span> の候補
          </>
        ) : (
          <>「{query.title}」の候補</>
        )}
      </p>

      {loading ? (
        <div aria-busy="true" aria-label="読み込み中" className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-[92px] gap-3">
              <div className="aspect-[5/7] animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
              <div className="grid flex-1 content-start gap-2 pt-1">
                <div className="h-4 w-4/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
                <div className="h-3 w-2/5 animate-pulse rounded bg-muted motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <p
          role="alert"
          className="rounded-[10px] bg-destructive/8 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      ) : response && response.candidates.length > 0 ? (
        <ul aria-label="候補" className="grid gap-2">
          {response.candidates.map((c) => (
            <li
              key={`${c.source}:${c.sourceRef}`}
              className="flex items-center gap-3 rounded-[12px] border px-3 py-2.5"
            >
              <CandidateImage url={c.imageUrl} className="w-[52px]" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[15px] leading-[1.4]">{c.title}</p>
                <p className="mt-1 flex flex-wrap gap-x-2.5 text-xs text-muted-foreground">
                  <span>{SOURCE_LABELS[c.source]}</span>
                  {(c.platformName ?? c.rawPlatform) && (
                    <span>{c.platformName ?? c.rawPlatform}</span>
                  )}
                  {c.jan && <span className="tabular-nums">{c.jan}</span>}
                </p>
              </div>
              <Button className={`${SMALL} flex-none`} onClick={() => onChoose(c)}>
                これを{verb}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-6 text-center text-muted-foreground">候補が見つかりませんでした</p>
      )}

      {misses.length > 0 && (
        <ul
          aria-label="取得元ごとの結果"
          className="grid gap-0.5 text-[13px] text-muted-foreground"
        >
          {misses.map((a) => (
            <li key={a.source}>
              {SOURCE_LABELS[a.source]}：{ATTEMPT_LABELS[a.status as keyof typeof ATTEMPT_LABELS]}
            </li>
          ))}
        </ul>
      )}

      {!loading && (
        <div className="grid gap-2">
          <span id={othersId} className="text-[13px] text-muted-foreground">
            他の取得元で探す
          </span>
          <div role="group" aria-labelledby={othersId} className="flex gap-2">
            {SOURCES.map((s) => (
              <Button
                key={s}
                variant="outline"
                className={`${SMALL} flex-1`}
                disabled={isJan && s === "igdb"}
                onClick={() => retryWith(s)}
              >
                {SOURCE_LABELS[s]}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <Button variant="outline" className={`${SMALL} flex-1`} onClick={onBack}>
          探し直す
        </Button>
        <Button variant="outline" className={`${SMALL} flex-1`} onClick={() => onChoose(null)}>
          手入力にする
        </Button>
      </div>

      <SourceCredits />
    </div>
  );
}
