import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import type { Candidate } from "../../../relay/src/api-types";
import { useCollectionApi } from "@/collection/CollectionApiContext";
import type { Collection } from "@/collection/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ImageSource } from "@/images/upload";
import { SOURCE_LABELS } from "@/register/labels";
import { matchPlatform, registrationTargets, splitProductTitle } from "@/register/matching";
import { SourceCredits } from "@/register/SourceCredits";
import type { LookupRequest } from "@/relay/client";
import { useRelayApi } from "@/relay/RelayApiContext";
import { parseJan } from "@/routes/detail/EditionDialog";
import { saveWishlistItem, type WishDraft } from "@/wishlist/save";
import { CoverPicker } from "./CoverPicker";
import { PlatformField, Section, TargetChoice, TextField } from "./fields";

const NEW = "new";

type SoftTarget = Exclude<WishDraft["target"], { kind: "new" }>;
const targetKey = (t: SoftTarget) =>
  t.kind === "edition" ? `edition:${t.editionId}` : `work:${t.workId}`;

const trimOrNull = (text: string) => (text.trim() === "" ? null : text.trim());

// 購入予定に入れる内容（どの作品のどの機種の版か、メモ）を入れて保存する。呼ぶ側は key を変えて作り直す
export function WishFormStep({
  candidate,
  searched = null,
  collection,
  onSaved,
  onBack,
}: {
  candidate: Candidate | null;
  /** 候補を選ばずに手入力にしたときの、探した内容 */
  searched?: LookupRequest | null;
  collection: Collection;
  onSaved: () => void;
  onBack: () => void;
}) {
  const api = useCollectionApi();
  const relay = useRelayApi();
  const memoId = useId();
  const platforms = useMemo(
    () => [...collection.platforms].sort((a, b) => a.sortOrder - b.sortOrder),
    [collection.platforms],
  );
  const platformName = (id: string) => collection.platforms.find((p) => p.id === id)?.name ?? "";

  const [choice, setChoice] = useState<{ key: string; among: string } | null>(null);
  // 候補の商品名を、作品のタイトルと版の名前に分けておく（どちらも直せる）
  const [product] = useState(() => (candidate ? splitProductTitle(candidate.title) : null));
  const [title, setTitle] = useState(() =>
    product ? product.title : searched && "title" in searched ? searched.title : "",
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
  const [editionName, setEditionName] = useState(product?.editionName ?? "");
  const [janText, setJanText] = useState(
    () => candidate?.jan ?? (searched && "jan" in searched ? searched.jan : null) ?? "",
  );
  const [cover, setCover] = useState<ImageSource | null>(() =>
    candidate?.imageUrl ? { kind: "url", url: candidate.imageUrl } : null,
  );
  const [memo, setMemo] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const jan = parseJan(janText);
  const janValue = jan.ok ? jan.jan : null;
  // 購入予定はソフトだけ。登録と同じ候補（同じ JAN の版、似たタイトルの作品）を出す
  const targets = useMemo(
    () =>
      registrationTargets(collection, { kind: "soft", jan: janValue, title }).filter(
        (t): t is SoftTarget => t.kind !== "model",
      ),
    [collection, janValue, title],
  );
  const among = targets.map(targetKey).join("|");
  const chosen = choice?.among === among ? choice.key : null;
  const pickable = (t: SoftTarget) => !(t.kind === "edition" && t.wishlisted);
  const target: WishDraft["target"] | null =
    targets.length === 0 || chosen === NEW
      ? { kind: "new" }
      : (targets.find((t) => targetKey(t) === chosen && pickable(t)) ?? null);
  const choiceKey = target === null ? null : target.kind === "new" ? NEW : targetKey(target);

  const draft = ((): WishDraft | null => {
    if (target === null) return null;
    if (target.kind !== "edition" && (platformId === "" || !jan.ok)) return null;
    if (target.kind === "new" && title.trim() === "") return null;
    return {
      target,
      title: title.trim(),
      edition: { platformId, editionName: trimOrNull(editionName), jan: janValue },
      source: candidate?.source ?? "manual",
      sourceRef: candidate?.sourceRef ?? null,
      cover: relay ? cover : null,
      memo,
    };
  })();

  const save = async () => {
    if (!draft || pending) return;
    setPending(true);
    setError(null);
    try {
      const { already, coverFailed } = await saveWishlistItem({ api, relay }, draft);
      // もう入っていたときは今の行を残し、入力したメモは使わない（ほかの端末で書いたメモを上書きしない）
      if (already && memo.trim() !== "")
        toast.warning(
          "もう購入予定に入っています。入力したメモは保存していないので、購入予定の画面で直してください",
        );
      else if (already) toast("もう購入予定に入っています");
      else if (coverFailed)
        toast.warning("購入予定に追加しました。パッケージ画像は保存できませんでした");
      else toast.success("購入予定に追加しました");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存できませんでした");
      setPending(false);
    }
  };

  const label = (t: SoftTarget) => {
    if (t.kind === "work") return `「${t.title}」の別の版として追加`;
    const base = `「${t.workTitle}」${platformName(t.platformId)}`;
    if (t.wishlisted) return `${base}（もう購入予定に入っています）`;
    return t.copies > 0 ? `${base}（${t.copies}本持っています）` : base;
  };
  const showNewFields = target === null || target.kind !== "edition";
  const ownedTarget = target?.kind === "edition" && target.copies > 0 ? target : null;

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h3 className="text-lg font-medium">購入予定に入れる内容</h3>
        {candidate && (
          <p className="text-sm break-words text-muted-foreground">
            {SOURCE_LABELS[candidate.source]}の候補：{candidate.rawTitle}
          </p>
        )}
      </div>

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
          <TextField
            label="JAN"
            inputMode="numeric"
            value={janText}
            onChange={setJanText}
            error={jan.ok ? null : jan.message}
          />
          <CoverPicker
            value={relay ? cover : null}
            onChange={setCover}
            candidateUrl={candidate?.imageUrl ?? null}
            disabled={!relay}
          />
        </Section>
      )}

      {targets.length > 0 && (
        <TargetChoice
          options={[
            ...targets.map((t) => ({ key: targetKey(t), label: label(t), disabled: !pickable(t) })),
            { key: NEW, label: "新しい作品として追加" },
          ]}
          value={choiceKey}
          onChange={(key) => setChoice({ key, among })}
          note={
            ownedTarget ? (
              <p className="text-sm text-status-owned">
                もう持っています（{ownedTarget.copies}本）。それでも購入予定に追加できます。
              </p>
            ) : target === null ? (
              <p className="text-sm text-muted-foreground">
                すでにあるものと同じかもしれません。どこに追加するか選んでください
              </p>
            ) : null
          }
        />
      )}

      <div className="grid gap-1.5 border-t pt-4">
        <label htmlFor={memoId} className="text-[13px] text-muted-foreground">
          メモ
        </label>
        <Textarea
          id={memoId}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="中古で3000円以下なら、など"
          className="min-h-20 rounded-[10px] px-3 text-base md:text-base"
        />
      </div>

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
          {pending ? "保存しています…" : "購入予定に追加"}
        </Button>
      </div>
      {candidate && <SourceCredits />}
    </div>
  );
}
