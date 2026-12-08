import { useEffect } from "react";
import { useCollection } from "@/collection/CollectionApiContext";
import { Button } from "@/components/ui/button";
import { useImportSession } from "@/import/ImportSessionContext";
import { useRelayApi } from "@/relay/RelayApiContext";
import { FileStep } from "./import/FileStep";
import { MappingStep } from "./import/MappingStep";
import { ResultStep } from "./import/ResultStep";
import { ReviewStep } from "./import/ReviewStep";

// /import：スプレッドシートの CSV を取り込む（PC 向け）
export default function ImportPage() {
  const session = useImportSession();
  const relay = useRelayApi();
  const collectionQuery = useCollection();
  const collection = collectionQuery.data;
  const { state } = session;
  const stage = state.step === "review" && state.phase === "done" ? "done" : state.step;

  // 段が変わったら画面の上に戻す（対応づけの下のボタンから確認へ進んだときなど）
  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, [stage]);

  return (
    <div className="mx-auto grid max-w-[960px] gap-5 px-4 pt-[18px] pb-20">
      <h2 className="text-xl font-medium">取り込み</h2>
      {!collection ? (
        collectionQuery.isError ? (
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
        )
      ) : state.step === "file" ? (
        <FileStep
          error={state.error}
          onFile={(file) => void session.chooseFile(file, collection.platforms)}
        />
      ) : state.step === "mapping" ? (
        <MappingStep
          state={state}
          platforms={collection.platforms}
          dispatch={session.dispatch}
          onStart={() => session.start(collection.platforms)}
          onBack={session.reset}
        />
      ) : state.phase === "done" ? (
        <ResultStep state={state} collection={collection} session={session} />
      ) : (
        <ReviewStep
          state={state}
          collection={collection}
          relayAvailable={Boolean(relay)}
          session={session}
        />
      )}
    </div>
  );
}
