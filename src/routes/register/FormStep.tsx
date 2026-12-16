import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Candidate } from "../../../relay/src/api-types";
import { NotFoundError } from "@/collection/api";
import { useCollectionApi } from "@/collection/CollectionApiContext";
import { consoleTitle } from "@/collection/shelf";
import type { Collection } from "@/collection/types";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ImageSource } from "@/images/upload";
import { SOURCE_LABELS } from "@/register/labels";
import { SourceCredits } from "@/register/SourceCredits";
import {
  consoleColorEdition,
  matchPlatform,
  registrationTargets,
  splitProductTitle,
  type RegistrationTarget,
} from "@/register/matching";
import { saveRegistration, type RegistrationDraft } from "@/register/save";
import type { LookupRequest } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { CHOICE, CopyFields, emptyCopyDraft, toCopyInput } from "@/routes/detail/CopyDialog";
import { parseJan } from "@/routes/detail/EditionDialog";
import { emptyUnitDraft, toUnitInput, UnitFields } from "@/routes/detail/UnitDialog";
import { CoverPicker } from "./CoverPicker";
import { PlatformField, Section, TargetChoice, TextField } from "./fields";
import { PhotoPicker } from "./PhotoPicker";

type Kind = "soft" | "console";
const KIND_LABELS: Record<Kind, string> = { soft: "ソフト", console: "ゲーム機" };
const MAX_PHOTOS = 5;
const NEW = "new";
const NO_RELAY = "中継役のURLが設定されていないので、画像は付けられません";

const targetKey = (t: RegistrationTarget) =>
  t.kind === "edition"
    ? `edition:${t.editionId}`
    : t.kind === "work"
      ? `work:${t.workId}`
      : `model:${t.modelId}`;

function targetLabel(t: RegistrationTarget, collection: Collection): string {
  const platform = (id: string) => collection.platforms.find((p) => p.id === id);
  if (t.kind === "edition") {
    const name = platform(t.platformId)?.name ?? "";
    return t.wishlisted && t.copies === 0
      ? `「${t.workTitle}」${name}（購入予定にある版）として登録`
      : `「${t.workTitle}」${name}に${t.copies + 1}本目として追加`;
  }
  if (t.kind === "work") return `「${t.title}」の別の版として追加`;
  const model = collection.consoleModels.find((m) => m.id === t.modelId);
  const pf = platform(t.platformId);
  const title = model && pf ? consoleTitle(model, pf) : (pf?.name ?? "");
  return `${title}に${t.units + 1}台目として追加`;
}

const trimOrNull = (text: string) => (text.trim() === "" ? null : text.trim());

/**
 * 「買った」の登録先：購入予定の版（初期値）と、同じ作品の別の版（違う版を買ったとき）。
 * 版が見つからなければ null。呼ぶ側（RegisterPage）が、版が読めているときだけ「買った」で開く
 */
function purchaseTargets(collection: Collection, editionId: string): RegistrationTarget[] | null {
  for (const work of collection.works) {
    const edition = work.editions.find((e) => e.id === editionId);
    if (!edition) continue;
    return [
      {
        kind: "edition",
        editionId,
        workTitle: work.title,
        platformId: edition.platformId,
        copies: edition.copies.length,
        wishlisted: true,
      },
      { kind: "work", workId: work.id, title: work.title, score: 1 },
    ];
  }
  return null;
}

// 登録する内容を入れて保存する。呼ぶ側は登録ごとに key を変えて作り直す
export function FormStep({
  candidate,
  searched = null,
  collection,
  onSaved,
  onBack,
  purchase,
  onPurchaseGone,
}: {
  candidate: Candidate | null;
  /** 候補を選ばずに手入力にしたときの、探した内容（JAN・タイトル・機種を入れておく） */
  searched?: LookupRequest | null;
  collection: Collection;
  onSaved: () => void;
  onBack: () => void;
  /** 購入予定の「買った」から来たとき。ソフトに固定し、保存したら購入予定から外す */
  purchase?: { itemId: string; editionId: string };
  /** 「買った」の保存が、購入予定が見つからずに失敗したとき（呼ぶ側が読み直して、見つからない旨を出す） */
  onPurchaseGone?: () => void;
}) {
  const api = useCollectionApi();
  const relay = useRelayApi();
  const platforms = useMemo(
    () => [...collection.platforms].sort((a, b) => a.sortOrder - b.sortOrder),
    [collection.platforms],
  );

  const [kind, setKind] = useState<Kind>("soft");
  // 「買った」の登録先は入力で変わらないので、最初に1回だけ作る
  const [bought] = useState(() =>
    purchase ? purchaseTargets(collection, purchase.editionId) : null,
  );
  // 選んだ登録先は、そのときの候補の組と一緒に持つ。候補が変わったら選び直してもらう
  // 「買った」では購入予定の版を選んでおく
  const [choice, setChoice] = useState<{ key: string; among: string } | null>(() =>
    bought ? { key: targetKey(bought[0]), among: bought.map(targetKey).join("|") } : null,
  );
  // 候補の商品名を、作品のタイトルと版の名前に分けておく（どちらも直せる）
  const [product] = useState(() => (candidate ? splitProductTitle(candidate.title) : null));
  const [title, setTitle] = useState(() =>
    product ? product.title : searched && "title" in searched ? searched.title : "",
  );
  const [platformId, setPlatformId] = useState(
    () =>
      (bought?.[0].kind === "edition" ? bought[0].platformId : null) ||
      (candidate
        ? matchPlatform(collection.platforms, candidate)
        : searched?.platform
          ? matchPlatform(collection.platforms, {
              platformName: searched.platform,
              rawPlatform: null,
            })
          : null) ||
      "",
  );
  const [editionName, setEditionName] = useState(product?.editionName ?? "");
  // 候補に JAN がなければ（取得元が返さないこともある）、探した JAN を入れておく
  const [janText, setJanText] = useState(
    () => candidate?.jan ?? (searched && "jan" in searched ? searched.jan : null) ?? "",
  );
  const [modelNumber, setModelNumber] = useState("");
  const [colorEdition, setColorEdition] = useState(() => {
    if (!candidate) return "";
    const matched = collection.platforms.find((p) => p.id === platformId);
    return consoleColorEdition(candidate.title, [
      matched?.name,
      candidate.platformName,
      candidate.rawPlatform,
    ]);
  });
  const [cover, setCover] = useState<ImageSource | null>(() =>
    candidate?.imageUrl ? { kind: "url", url: candidate.imageUrl } : null,
  );
  const [copy, setCopy] = useState(emptyCopyDraft);
  const [unit, setUnit] = useState(emptyUnitDraft);
  const [photos, setPhotos] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const jan = parseJan(janText);
  const janValue = jan.ok ? jan.jan : null;
  const targets = useMemo(
    () => bought ?? registrationTargets(collection, { kind, jan: janValue, title }),
    [bought, collection, kind, janValue, title],
  );
  const among = targets.map(targetKey).join("|");
  const chosen = choice?.among === among ? choice.key : null;
  const target: RegistrationDraft["target"] | null =
    targets.length === 0 || chosen === NEW
      ? { kind: "new" }
      : ((targets.find((t) => targetKey(t) === chosen) as
          RegistrationDraft["target"] | undefined) ?? null);
  const choiceKey = target === null ? null : target.kind === "new" ? NEW : targetKey(target);

  const isDownload = kind === "soft" && copy.format === "download";
  const draft = ((): RegistrationDraft | null => {
    if (target === null) return null;
    const common = {
      source: candidate?.source ?? ("manual" as const),
      sourceRef: candidate?.sourceRef ?? null,
      cover: relay ? cover : null,
      photos: relay && !isDownload ? photos : [],
    };
    const needsNew = target.kind !== "edition" && target.kind !== "model";
    if (needsNew && (platformId === "" || !jan.ok)) return null;
    if (kind === "soft") {
      if (target.kind === "model") return null;
      if (target.kind === "new" && title.trim() === "") return null;
      const copyInput = toCopyInput(copy);
      if (!copyInput) return null;
      return {
        kind,
        target,
        title: title.trim(),
        edition: { platformId, editionName: trimOrNull(editionName), jan: janValue },
        copy: copyInput,
        ...(purchase ? { wishlistItemId: purchase.itemId } : {}),
        ...common,
      };
    }
    if (target.kind === "edition" || target.kind === "work") return null;
    const unitInput = toUnitInput(unit);
    if (!unitInput) return null;
    return {
      kind,
      target,
      model: {
        platformId,
        modelNumber: trimOrNull(modelNumber),
        colorEdition: trimOrNull(colorEdition),
        jan: janValue,
      },
      unit: unitInput,
      ...common,
    };
  })();

  // 保存を押せないときに、足りないものを画面の順に出す（スマホの長い入力画面で、何が足りないか分かるように）
  const missing = ((): string[] => {
    if (draft) return [];
    const ready = kind === "soft" ? toCopyInput(copy) !== null : toUnitInput(unit) !== null;
    const condition = ready ? [] : ["状態"];
    // 登録先によって要る欄が変わるので、選ぶまでは登録先と状態だけを出す
    if (target === null) return ["登録先", ...condition];
    const needsNew = target.kind !== "edition" && target.kind !== "model";
    return [
      ...(kind === "soft" && target.kind === "new" && title.trim() === "" ? ["タイトル"] : []),
      ...(needsNew && platformId === "" ? ["機種"] : []),
      ...(needsNew && !jan.ok ? ["正しいJAN"] : []),
      ...condition,
    ];
  })();
  const missingId = useId();

  const save = async () => {
    if (!draft || pending) return;
    setPending(true);
    setError(null);
    try {
      const { coverFailed } = await saveRegistration({ api, relay }, draft);
      const done = purchase ? "登録しました。購入予定から外しました" : "登録しました";
      if (coverFailed) toast.warning(`${done}。パッケージ画像は保存できませんでした`);
      else toast.success(done);
      onSaved();
    } catch (e) {
      // 同じ入力のままもう一度保存しても同じ失敗になるので、入力の段を閉じてもらう
      if (purchase && onPurchaseGone && e instanceof NotFoundError) {
        onPurchaseGone();
        return;
      }
      setError(e instanceof Error ? e.message : "保存できませんでした");
      setPending(false);
    }
  };

  const showNewFields = target === null || target.kind === "new" || target.kind === "work";
  const coverPicker = (
    <CoverPicker
      value={relay ? cover : null}
      onChange={setCover}
      candidateUrl={candidate?.imageUrl ?? null}
      disabled={!relay}
    />
  );
  const janField = (
    <TextField
      label="JAN"
      inputMode="numeric"
      value={janText}
      onChange={setJanText}
      error={jan.ok ? null : jan.message}
    />
  );

  // 登録先の候補は入力中のタイトル・JAN から出し直すので、入力欄より後に置き、出ても欄が動かないようにする
  const targetChoice = targets.length > 0 && (
    <TargetChoice
      options={[
        ...targets.map((t) => ({ key: targetKey(t), label: targetLabel(t, collection) })),
        // 「買った」では新しい作品は出さない（購入予定の作品のどれかの版として登録する）
        ...(bought
          ? []
          : [
              {
                key: NEW,
                label: kind === "soft" ? "新しい作品として登録" : "新しい機種の情報として登録",
              },
            ]),
      ]}
      value={choiceKey}
      onChange={(key) => setChoice({ key, among })}
      note={
        target === null && (
          <p className="text-sm text-muted-foreground">
            すでに持っているものと同じかもしれません。どこに登録するか選んでください
          </p>
        )
      }
    />
  );

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h3 className="text-lg font-medium">登録する内容</h3>
        {candidate && (
          <p className="text-sm break-words text-muted-foreground">
            {SOURCE_LABELS[candidate.source]}の候補：{candidate.rawTitle}
          </p>
        )}
      </div>

      {!bought && (
        <ToggleGroup
          aria-label="種類"
          type="single"
          value={kind}
          onValueChange={(v) => {
            if (v === "soft" || v === "console") {
              setKind(v);
              setChoice(null);
            }
          }}
          spacing={2}
          className="w-full"
        >
          {(["soft", "console"] as const).map((k) => (
            <ToggleGroupItem
              key={k}
              value={k}
              className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
            >
              {KIND_LABELS[k]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      {kind === "soft" ? (
        <>
          {showNewFields && (
            <Section title="作品と版">
              {(target === null || target.kind === "new") && (
                <TextField label="タイトル" value={title} onChange={setTitle} />
              )}
              <PlatformField platforms={platforms} value={platformId} onChange={setPlatformId} />
              <TextField
                label="版の名前"
                value={editionName}
                onChange={setEditionName}
                placeholder="通常版、限定版など（なくてもよい）"
              />
              {janField}
              {coverPicker}
            </Section>
          )}
          {targetChoice}
          <Section title="1本">
            <CopyFields value={copy} onChange={setCopy} />
          </Section>
        </>
      ) : (
        <>
          {showNewFields && (
            <Section title="機種の情報">
              <PlatformField platforms={platforms} value={platformId} onChange={setPlatformId} />
              <TextField label="型番" value={modelNumber} onChange={setModelNumber} />
              <TextField label="色・エディション" value={colorEdition} onChange={setColorEdition} />
              {janField}
              {coverPicker}
            </Section>
          )}
          {targetChoice}
          <Section title="1台">
            <UnitFields value={unit} onChange={setUnit} />
          </Section>
        </>
      )}

      <PhotoPicker
        value={photos}
        onChange={setPhotos}
        max={MAX_PHOTOS}
        disabledReason={
          !relay ? NO_RELAY : isDownload ? "ダウンロード版には写真を付けられません" : null
        }
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          className="h-10 rounded-[10px] px-4"
          disabled={pending}
          onClick={onBack}
        >
          戻る
        </Button>
        <Button
          className="h-10 rounded-[10px] px-4"
          disabled={!draft || pending}
          aria-describedby={missing.length > 0 ? missingId : undefined}
          onClick={() => void save()}
        >
          {pending ? "保存しています…" : "保存"}
        </Button>
      </div>
      {missing.length > 0 && (
        <p id={missingId} className="-mt-3 text-right text-sm text-muted-foreground">
          足りないもの：{missing.join("・")}
        </p>
      )}
      {candidate && <SourceCredits />}
    </div>
  );
}
