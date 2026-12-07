import { useId, useState, type FormEvent } from "react";
import type { Platform } from "@/collection/types";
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
import { BarcodeScanner } from "@/register/BarcodeScanner";
import { normalizeJanInput } from "@/register/jan";
import type { SearchMode } from "@/register/state";
import type { LookupRequest } from "@/relay/client";
import { CHOICE } from "@/routes/detail/CopyDialog";

const MODE_LABELS: Record<SearchMode, string> = {
  camera: "カメラ",
  jan: "番号",
  title: "タイトル",
  manual: "手入力",
};
const FIELD = "h-11 rounded-[10px] px-3 text-base md:text-base";
const ANY_PLATFORM = "__any__";

export function SearchStep({
  mode,
  modes,
  platforms,
  onMode,
  onSearch,
  onManual,
  verb = "登録",
}: {
  mode: SearchMode;
  /** 使える探し方。中継役がなければ手入力だけ */
  modes: SearchMode[];
  platforms: Platform[];
  onMode: (mode: SearchMode) => void;
  onSearch: (query: LookupRequest) => void;
  onManual: () => void;
  /** 購入予定の追加では「追加」 */
  verb?: "登録" | "追加";
}) {
  return (
    <div className="grid gap-5">
      {modes.length > 1 && (
        <ToggleGroup
          aria-label="探し方"
          type="single"
          value={mode}
          onValueChange={(v) => {
            if (v) onMode(v as SearchMode);
          }}
          spacing={2}
          className="w-full"
        >
          {modes.map((m) => (
            <ToggleGroupItem
              key={m}
              value={m}
              className={`min-h-11 flex-1 rounded-[10px] text-sm ${CHOICE}`}
            >
              {MODE_LABELS[m]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {mode === "camera" && <BarcodeScanner onDetected={(jan) => onSearch({ jan })} />}
      {mode === "jan" && <JanSearch onSearch={onSearch} />}
      {mode === "title" && <TitleSearch platforms={platforms} onSearch={onSearch} />}
      {mode === "manual" && (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            パッケージのないソフトや、取得元で見つからないものは、タイトルと機種を入れて{verb}
            します。
          </p>
          <Button className="h-11 rounded-[10px] text-base" onClick={onManual}>
            手入力で{verb}する
          </Button>
        </div>
      )}
    </div>
  );
}

function JanSearch({ onSearch }: { onSearch: (query: LookupRequest) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const jan = normalizeJanInput(text);
    if (!jan) {
      setError("JANは8桁か13桁の数字で入れてください");
      return;
    }
    onSearch({ jan });
  };
  return (
    <form onSubmit={submit} className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted-foreground">
        JAN（バーコードの数字）
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          // USB のバーコードリーダーは数字のあとに Enter を送るので、そのまま探せる
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${FIELD} flex-1 tabular-nums`}
        />
        <Button type="submit" className="h-11 rounded-[10px] px-5 text-base">
          探す
        </Button>
      </div>
      <p id={`${id}-error`} className="min-h-5 text-sm text-destructive">
        {error}
      </p>
    </form>
  );
}

function TitleSearch({
  platforms,
  onSearch,
}: {
  platforms: Platform[];
  onSearch: (query: LookupRequest) => void;
}) {
  const titleId = useId();
  const platformLabelId = useId();
  const [title, setTitle] = useState("");
  const [platformId, setPlatformId] = useState(ANY_PLATFORM);
  const trimmed = title.trim();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    const platform = platforms.find((p) => p.id === platformId)?.name;
    onSearch(platform ? { title: trimmed, platform } : { title: trimmed });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor={titleId} className="text-[13px] text-muted-foreground">
          タイトル
        </label>
        <Input
          id={titleId}
          autoFocus
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={FIELD}
        />
      </div>
      <div className="grid gap-1.5">
        <span id={platformLabelId} className="text-[13px] text-muted-foreground">
          機種（任意）
        </span>
        <Select value={platformId} onValueChange={setPlatformId}>
          <SelectTrigger
            aria-labelledby={platformLabelId}
            className={`${FIELD} w-full data-[size=default]:h-11`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY_PLATFORM}>指定しない</SelectItem>
            {[...platforms]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" disabled={!trimmed} className="h-11 rounded-[10px] text-base">
        探す
      </Button>
    </form>
  );
}
