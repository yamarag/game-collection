import { useEffect, useMemo, useReducer } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthProvider";
import type { SourceId } from "../../relay/src/api-types";
import { DEFAULT_SOURCE_PRIORITY } from "@/collection/api";
import { useCollection, useCollectionApi } from "@/collection/CollectionApiContext";
import type { Platform } from "@/collection/types";
import { Button } from "@/components/ui/button";
import { canUseCamera, prefersCamera } from "@/register/camera";
import { initialRegisterState, registerReducer, type SearchMode } from "@/register/state";
import { RelayError, type LookupRequest } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { CandidatesStep } from "./register/CandidatesStep";
import { FormStep } from "./register/FormStep";
import { SearchStep } from "./register/SearchStep";

const NO_PLATFORMS: Platform[] = [];

export default function RegisterPage() {
  const relay = useRelayApi();
  const api = useCollectionApi();
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const collectionQuery = useCollection();
  const collection = collectionQuery.data;
  const platforms = collection?.platforms ?? NO_PLATFORMS;

  const priorityKey = ["source-priority", userId];
  const loadPriority = () => api.fetchSourcePriority();
  // 画面を開いたら読み始める。設定画面（P7）で変えた順を、開くたびに読み直す
  useQuery({
    queryKey: priorityKey,
    queryFn: loadPriority,
    enabled: Boolean(userId && relay),
    staleTime: 0,
  });
  // 取得元の順は、読み込み中なら読み終わるのを待つ（中継役は見つかった取得元で止めるため、順が違うと候補が変わる）
  const resolveSources = (): Promise<SourceId[]> =>
    queryClient
      .fetchQuery({ queryKey: priorityKey, queryFn: loadPriority, staleTime: 60_000 })
      .catch(() => DEFAULT_SOURCE_PRIORITY);

  const modes = useMemo<SearchMode[]>(
    () =>
      relay
        ? [...(canUseCamera() ? ["camera" as const] : []), "jan", "title", "manual"]
        : ["manual"],
    [relay],
  );
  const [state, dispatch] = useReducer(registerReducer, undefined, () =>
    initialRegisterState(relay ? (prefersCamera() ? "camera" : "jan") : "manual"),
  );

  // 画面の上に戻す（連続登録で次を読むとき、候補から入力に進むとき）
  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, [state.step]);

  const search = (query: LookupRequest) => {
    if (!relay) return;
    // query は結果を受け取るときの目印（探し直した後の古い結果を捨てる）
    dispatch({ type: "search", query });
    void (async () => {
      const full: LookupRequest = { ...query, sources: query.sources ?? (await resolveSources()) };
      try {
        dispatch({ type: "results", query, response: await relay.lookup(full) });
      } catch (error) {
        dispatch({
          type: "failed",
          query,
          message: error instanceof RelayError ? error.message : "候補を探せませんでした",
        });
      }
    })();
  };

  const saved = async () => {
    // 次の登録で「2本目として追加」などの候補を正しく出すため、読み直してから戻る
    await queryClient.invalidateQueries({ queryKey: ["collection"] });
    dispatch({ type: "saved" });
  };

  return (
    <div className="mx-auto grid max-w-[560px] gap-5 px-4 pt-[18px] pb-20">
      <h2 className="text-xl font-medium">登録</h2>
      {!relay && (
        <p className="rounded-[10px] bg-muted px-4 py-3 text-sm text-muted-foreground">
          中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元で探せません
        </p>
      )}
      {state.step === "search" && (
        <SearchStep
          key={state.round}
          mode={state.mode}
          modes={modes}
          platforms={platforms}
          onMode={(mode) => dispatch({ type: "mode", mode })}
          onSearch={search}
          onManual={() => dispatch({ type: "choose", candidate: null })}
        />
      )}
      {state.step === "candidates" && (
        <CandidatesStep
          state={state}
          onSearch={search}
          onChoose={(candidate) => dispatch({ type: "choose", candidate })}
          onBack={() => dispatch({ type: "back" })}
        />
      )}
      {state.step === "form" &&
        (collection ? (
          <FormStep
            key={state.formKey}
            candidate={state.candidate}
            searched={state.previous?.query ?? null}
            collection={collection}
            onSaved={() => void saved()}
            onBack={() => dispatch({ type: "back" })}
          />
        ) : collectionQuery.isError ? (
          <div className="py-10 text-center">
            <p className="text-muted-foreground">読み込めませんでした</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => void collectionQuery.refetch()}
            >
              もう一度読み込む
            </Button>
          </div>
        ) : (
          <div
            aria-busy="true"
            aria-label="読み込み中"
            className="h-40 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none"
          />
        ))}
    </div>
  );
}
