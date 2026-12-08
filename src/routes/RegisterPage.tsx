import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useCollection } from "@/collection/CollectionApiContext";
import type { Platform } from "@/collection/types";
import { Button } from "@/components/ui/button";
import { canUseCamera, prefersCamera } from "@/register/camera";
import { normalizeJanInput } from "@/register/jan";
import {
  initialRegisterState,
  registerReducer,
  type RegisterState,
  type SearchMode,
} from "@/register/state";
import { RelayError, type LookupRequest } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { useSearchSourcePriority } from "@/settings/SettingsApiContext";
import { CandidatesStep } from "./register/CandidatesStep";
import { FormStep } from "./register/FormStep";
import { SearchStep } from "./register/SearchStep";
import { WishFormStep } from "./register/WishFormStep";

const NO_PLATFORMS: Platform[] = [];

// 検索画面から来たときの ?jan=・?title=（最初に1回だけ、その条件で探す）
function readInitialQuery(params: URLSearchParams): LookupRequest | null {
  const jan = normalizeJanInput(params.get("jan") ?? "");
  if (jan) return { jan };
  const title = (params.get("title") ?? "").trim();
  return title ? { title } : null;
}

type Purpose = "own" | "wish";

// 「買った」から来たときの購入予定のID。?wishlist= は登録（own）のときだけ読む
const purchaseParam = (purpose: Purpose, params: URLSearchParams) =>
  purpose === "own" ? params.get("wishlist") : null;

/**
 * 登録画面。purpose が wish なら購入予定の追加（探す・候補は同じで、入力の段だけ購入予定用）。
 * ?wishlist= のあり・なしや purpose が変わったら作り直す。同じ部品が使い回されると、
 * 「買った」から開いたまま上のメニューの「登録」へ移っても、購入予定から外す登録が残るため
 */
export default function RegisterPage({ purpose = "own" }: { purpose?: Purpose }) {
  const [params] = useSearchParams();
  return (
    <RegisterScreen key={`${purpose}:${purchaseParam(purpose, params) ?? ""}`} purpose={purpose} />
  );
}

function RegisterScreen({ purpose }: { purpose: Purpose }) {
  const wish = purpose === "wish";
  const verb = wish ? "追加" : "登録";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 開いたときの URL だけを見る（探し直したり保存したりしても、また探さない）
  const [initialQuery] = useState(() => readInitialQuery(params));
  // 購入予定の「買った」から来たときの購入予定のID
  const [purchaseItemId] = useState(() => purchaseParam(purpose, params));
  // 「買った」の保存が「見つからない」で失敗した（ほかの画面で外された・登録された）
  const [purchaseGone, setPurchaseGone] = useState(false);
  const relay = useRelayApi();
  const queryClient = useQueryClient();
  const collectionQuery = useCollection();
  const collection = collectionQuery.data;
  const platforms = collection?.platforms ?? NO_PLATFORMS;

  // 取得元の順は設定画面（P7）と同じ問い合わせ・同じキャッシュで読む。画面を開いたら読み始め、開くたびに読み直す。
  // 探すときは、読み込み中なら読み終わるのを待つ（中継役は見つかった取得元で止めるため、順が違うと候補が変わる）
  const resolveSources = useSearchSourcePriority(Boolean(relay));

  const modes = useMemo<SearchMode[]>(
    () =>
      relay
        ? [...(canUseCamera() ? ["camera" as const] : []), "jan", "title", "manual"]
        : ["manual"],
    [relay],
  );
  const [state, dispatch] = useReducer(registerReducer, undefined, (): RegisterState => {
    if (!relay) {
      const manual = initialRegisterState("manual");
      // 中継役がなければ、探した JAN・タイトルを入れた手入力の段で開く
      return initialQuery ? registerReducer(manual, { type: "choose", candidate: null }) : manual;
    }
    if (initialQuery) return initialRegisterState("jan" in initialQuery ? "jan" : "title");
    return initialRegisterState(prefersCamera() ? "camera" : "jan");
  });
  // 中継役がないとき、探した JAN・タイトルを入れるのは開いたときの入力の段だけ（次の登録には入れない）
  const [initialFormKey] = useState(() => (state.step === "form" ? state.formKey : null));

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

  // 検索画面から来たときは、開いたらすぐその条件で探す
  const searchedOnce = useRef(false);
  useEffect(() => {
    if (searchedOnce.current || !relay || !initialQuery) return;
    searchedOnce.current = true;
    search(initialQuery);
    // 最初の1回だけ。search は描くたびに作り直されるので依存に入れない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saved = async () => {
    // 次の登録で「2本目として追加」などの候補を正しく出すため、読み直してから戻る
    await queryClient.invalidateQueries({ queryKey: ["collection"] });
    if (wish) {
      navigate("/wishlist");
      return;
    }
    dispatch({ type: "saved" });
  };
  const searched =
    state.step === "form"
      ? (state.previous?.query ?? (state.formKey === initialFormKey ? initialQuery : null))
      : null;

  const noRelay = !relay && (
    <p className="rounded-[10px] bg-muted px-4 py-3 text-sm text-muted-foreground">
      中継役のURL（VITE_RELAY_URL）が設定されていないので、取得元で探せません
    </p>
  );
  const collectionPending = collectionQuery.isError ? (
    <div className="py-10 text-center">
      <p className="text-muted-foreground">読み込めませんでした</p>
      <Button variant="outline" className="mt-4" onClick={() => void collectionQuery.refetch()}>
        もう一度読み込む
      </Button>
    </div>
  ) : (
    <div
      aria-busy="true"
      aria-label="読み込み中"
      className="h-40 animate-pulse rounded-[12px] bg-muted motion-reduce:animate-none"
    />
  );

  // 「買った」：探す段は出さず、購入予定の版を選んだ入力の段から始める
  if (purchaseItemId) {
    const item = purchaseGone
      ? undefined
      : collection?.wishlist?.find((i) => i.id === purchaseItemId);
    // 作品と購入予定は別々に読むので、ほかの端末が足した直後は購入予定の行だけあって版がないことがある。
    // そのときも見つからない扱いにする（ふつうの登録にすると、購入予定から外さずに保存してしまう）
    const hasEdition =
      item !== undefined &&
      collection!.works.some((w) => w.editions.some((e) => e.id === item.editionId));
    return (
      <div className="mx-auto grid max-w-[560px] gap-5 px-4 pt-[18px] pb-20">
        <h2 className="text-xl font-medium">登録</h2>
        {noRelay}
        {!collection ? (
          collectionPending
        ) : !item || !hasEdition ? (
          <div className="grid justify-items-center gap-4 py-10 text-center">
            <p className="text-muted-foreground">
              購入予定が見つかりません。ほかの画面で消された可能性があります。
            </p>
            <Button asChild variant="outline" className="h-10 rounded-[10px] px-4">
              <Link to="/wishlist">購入予定に戻る</Link>
            </Button>
          </div>
        ) : (
          <FormStep
            key={item.id}
            candidate={null}
            collection={collection}
            purchase={{ itemId: item.id, editionId: item.editionId }}
            onSaved={() => {
              // 先に移る（読み直した後の、購入予定がない状態を見せない）
              navigate("/wishlist");
              void queryClient.invalidateQueries({ queryKey: ["collection"] });
            }}
            onBack={() => navigate("/wishlist")}
            onPurchaseGone={() => {
              setPurchaseGone(true);
              void queryClient.invalidateQueries({ queryKey: ["collection"] });
            }}
          />
        )}
      </div>
    );
  }

  // 保存の後などの読み直しに失敗したか、オフラインで止まっている（invalidateQueries はどちらでも戻ってくるので、
  // 問い合わせの状態で見る）。古いままだと、同じ JAN を続けて登録しても「2本目として追加」が出ず、別の作品ができてしまう
  const staleCollection = (collectionQuery.isRefetchError ||
    (collection !== undefined && collectionQuery.fetchStatus === "paused")) && (
    <div
      role="alert"
      className="grid gap-3 rounded-[10px] bg-muted px-4 py-3 text-sm sm:flex sm:items-center"
    >
      <p className="flex-1">
        持っているものを読み直せませんでした。
        {wish
          ? "このまま追加すると、すでにある版が候補に出ないことがあります"
          : "このまま同じものを登録すると、2本目として追加できず別の作品になることがあります"}
      </p>
      <Button
        variant="outline"
        className="h-9 justify-self-start rounded-[10px] px-3"
        onClick={() => void collectionQuery.refetch()}
      >
        もう一度読み込む
      </Button>
    </div>
  );

  return (
    <div className="mx-auto grid max-w-[560px] gap-5 px-4 pt-[18px] pb-20">
      <h2 className="text-xl font-medium">{wish ? "購入予定に追加" : "登録"}</h2>
      {noRelay}
      {staleCollection}
      {state.step === "search" && (
        <SearchStep
          key={state.round}
          mode={state.mode}
          modes={modes}
          platforms={platforms}
          onMode={(mode) => dispatch({ type: "mode", mode })}
          onSearch={search}
          onManual={() => dispatch({ type: "choose", candidate: null })}
          verb={verb}
        />
      )}
      {state.step === "candidates" && (
        <CandidatesStep
          state={state}
          onSearch={search}
          onChoose={(candidate) => dispatch({ type: "choose", candidate })}
          onBack={() => dispatch({ type: "back" })}
          verb={verb}
        />
      )}
      {state.step === "form" &&
        (collection ? (
          wish ? (
            <WishFormStep
              key={state.formKey}
              candidate={state.candidate}
              searched={searched}
              collection={collection}
              onSaved={() => void saved()}
              onBack={() => dispatch({ type: "back" })}
            />
          ) : (
            <FormStep
              key={state.formKey}
              candidate={state.candidate}
              searched={searched}
              collection={collection}
              onSaved={() => void saved()}
              onBack={() => dispatch({ type: "back" })}
            />
          )
        ) : (
          collectionPending
        ))}
    </div>
  );
}
