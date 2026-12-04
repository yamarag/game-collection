import { useId, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Candidate } from "../../../relay/src/api-types";
import { useCollectionApi } from "@/collection/CollectionApiContext";
import { consoleTitle } from "@/collection/shelf";
import type { Collection, Platform } from "@/collection/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ImageSource } from "@/images/upload";
import { SOURCE_LABELS } from "@/register/labels";
import { SourceCredits } from "@/register/SourceCredits";
import {
  cleanWorkTitle,
  consoleColorEdition,
  matchPlatform,
  registrationTargets,
  type RegistrationTarget,
} from "@/register/matching";
import { saveRegistration, type RegistrationDraft } from "@/register/save";
import type { LookupRequest } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { CHOICE, CopyFields, emptyCopyDraft, toCopyInput } from "@/routes/detail/CopyDialog";
import { parseJan } from "@/routes/detail/EditionDialog";
import { emptyUnitDraft, toUnitInput, UnitFields } from "@/routes/detail/UnitDialog";
import { CoverPicker } from "./CoverPicker";
import { PhotoPicker } from "./PhotoPicker";

type Kind = "soft" | "console";
const KIND_LABELS: Record<Kind, string> = { soft: "ソフト", console: "ゲーム機" };
const MAX_PHOTOS = 5;
const NEW = "new";
const FIELD = "h-11 rounded-[10px] px-3 text-base md:text-base";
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

function TextField({
  label,
  value,
  onChange,
  error,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  placeholder?: string;
  inputMode?: "numeric";
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={FIELD}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function PlatformField({
  platforms,
  value,
  onChange,
}: {
  platforms: Platform[];
  value: string;
  onChange: (id: string) => void;
}) {
  const labelId = useId();
  return (
    <div className="grid gap-1.5">
      <span id={labelId} className="text-[13px] text-muted-foreground">
        機種
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-labelledby={labelId}
          className="h-11 w-full rounded-[10px] px-3 text-base data-[size=default]:h-11"
        >
          <SelectValue placeholder="機種を選んでください" />
        </SelectTrigger>
        <SelectContent>
          {platforms.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-4">
      <h4 className="text-[15px] font-medium">{title}</h4>
      {children}
    </section>
  );
}

// 登録する内容を入れて保存する。呼ぶ側は登録ごとに key を変えて作り直す
export function FormStep({
  candidate,
  searched = null,
  collection,
  onSaved,
  onBack,
}: {
  candidate: Candidate | null;
  /** 候補を選ばずに手入力にしたときの、探した内容（JAN・タイトル・機種を入れておく） */
  searched?: LookupRequest | null;
  collection: Collection;
  onSaved: () => void;
  onBack: () => void;
}) {
  const api = useCollectionApi();
  const relay = useRelayApi();
  const platforms = useMemo(
    () => [...collection.platforms].sort((a, b) => a.sortOrder - b.sortOrder),
    [collection.platforms],
  );

  const [kind, setKind] = useState<Kind>("soft");
  // 選んだ登録先は、そのときの候補の組と一緒に持つ。候補が変わったら選び直してもらう
  const [choice, setChoice] = useState<{ key: string; among: string } | null>(null);
  const [title, setTitle] = useState(() =>
    candidate
      ? cleanWorkTitle(candidate.title)
      : searched && "title" in searched
        ? searched.title
        : "",
  );
  const [platformId, setPlatformId] = useState(
    () =>
      (candidate
        ? matchPlatform(collection.platforms, candidate)
        : searched?.platform
          ? matchPlatform(collection.platforms, {
              platformName: searched.platform,
              rawPlatform: null,
            })
          : null) || "",
  );
  const [editionName, setEditionName] = useState("");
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
    () => registrationTargets(collection, { kind, jan: janValue, title }),
    [collection, kind, janValue, title],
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

  const save = async () => {
    if (!draft || pending) return;
    setPending(true);
    setError(null);
    try {
      const { coverFailed } = await saveRegistration({ api, relay }, draft);
      if (coverFailed) toast.warning("登録しました。パッケージ画像は保存できませんでした");
      else toast.success("登録しました");
      onSaved();
    } catch (e) {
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
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-[13px] text-muted-foreground">登録先</legend>
      {[
        ...targets.map((t) => ({ key: targetKey(t), label: targetLabel(t, collection) })),
        {
          key: NEW,
          label: kind === "soft" ? "新しい作品として登録" : "新しい機種の情報として登録",
        },
      ].map((option) => (
        <label
          key={option.key}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-[15px] has-checked:border-selection has-checked:bg-selection-soft has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name="registration-target"
            value={option.key}
            checked={choiceKey === option.key}
            onChange={() => setChoice({ key: option.key, among })}
            className="size-4 accent-[var(--selection)]"
          />
          {option.label}
        </label>
      ))}
      {target === null && (
        <p className="text-sm text-muted-foreground">
          すでに持っているものと同じかもしれません。どこに登録するか選んでください
        </p>
      )}
    </fieldset>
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
          onClick={() => void save()}
        >
          {pending ? "保存しています…" : "保存"}
        </Button>
      </div>
      {candidate && <SourceCredits />}
    </div>
  );
}
