import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ImageSource } from "@/images/upload";
import { BlobImage } from "@/images/BlobImage";
import { Field } from "@/routes/detail/CopyDialog";
import { CandidateImage } from "./CandidateImage";

const ACTION = "h-10 justify-start rounded-[10px] px-3.5 font-normal";

function isWebUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

// パッケージ画像を選ぶ。候補の画像を初期値に、ファイル・画像のURL・画像なしから選べる
export function CoverPicker({
  value,
  onChange,
  candidateUrl,
  disabled,
  saved,
}: {
  value: ImageSource | null;
  onChange: (value: ImageSource | null) => void;
  candidateUrl: string | null;
  disabled: boolean;
  // すでに保存してある画像（詳細画面の編集で使う）。selected なら今の画像として見本に出す
  saved?: { url: string | undefined; selected: boolean; onSelect: () => void };
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlText, setUrlText] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const isCandidate = value?.kind === "url" && value.url === candidateUrl;

  const takeUrl = () => {
    const text = urlText.trim();
    if (!isWebUrl(text)) {
      setUrlError("http:// か https:// で始まるURLを入れてください");
      return;
    }
    onChange({ kind: "url", url: text });
    setUrlOpen(false);
    setUrlText("");
    setUrlError(null);
  };

  return (
    <Field label="パッケージ画像">
      {(labelId) => (
        <div role="group" aria-labelledby={labelId} className="grid gap-3">
          <div className="flex items-start gap-4">
            {saved?.selected ? (
              <div className="aspect-[5/7] w-24 flex-none overflow-hidden rounded-[4px_8px_8px_4px] bg-muted">
                {saved.url && (
                  <img
                    key={saved.url}
                    src={saved.url}
                    alt="パッケージ画像"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
            ) : value ? (
              <div className="aspect-[5/7] w-24 flex-none overflow-hidden rounded-[4px_8px_8px_4px] bg-muted">
                {value.kind === "url" ? (
                  <img
                    key={value.url}
                    src={value.url}
                    alt="パッケージ画像"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <BlobImage
                    blob={value.file}
                    alt="パッケージ画像"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
            ) : (
              <CandidateImage url={null} className="w-24" />
            )}
            <div className="grid flex-1 gap-2">
              <Button
                type="button"
                variant="outline"
                className={ACTION}
                disabled={disabled}
                onClick={() => fileRef.current?.click()}
              >
                ファイルを選ぶ
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                aria-label="パッケージ画像のファイル"
                className="hidden"
                disabled={disabled}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onChange({ kind: "file", file });
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="outline"
                className={ACTION}
                disabled={disabled}
                aria-expanded={urlOpen}
                onClick={() => setUrlOpen(!urlOpen)}
              >
                画像のURLから取り込む
              </Button>
              {candidateUrl && !isCandidate && (
                <Button
                  type="button"
                  variant="outline"
                  className={ACTION}
                  disabled={disabled}
                  onClick={() => onChange({ kind: "url", url: candidateUrl })}
                >
                  候補の画像に戻す
                </Button>
              )}
              {saved && !saved.selected && (
                <Button
                  type="button"
                  variant="outline"
                  className={ACTION}
                  disabled={disabled}
                  onClick={saved.onSelect}
                >
                  元の画像に戻す
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className={ACTION}
                disabled={disabled || (value === null && !saved?.selected)}
                onClick={() => onChange(null)}
              >
                画像なし
              </Button>
            </div>
          </div>
          {urlOpen && !disabled && (
            <div className="grid gap-1.5">
              <label htmlFor={urlId} className="text-[13px] text-muted-foreground">
                画像のURL
              </label>
              <div className="flex gap-2">
                <Input
                  id={urlId}
                  type="url"
                  inputMode="url"
                  value={urlText}
                  onChange={(e) => setUrlText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      takeUrl();
                    }
                  }}
                  aria-invalid={urlError !== null}
                  aria-describedby={urlError ? `${urlId}-error` : undefined}
                  className="h-11 rounded-[10px] px-3 text-base md:text-base"
                />
                <Button type="button" className="h-11 rounded-[10px] px-4" onClick={takeUrl}>
                  取り込む
                </Button>
              </div>
              {urlError && (
                <p id={`${urlId}-error`} className="text-sm text-destructive">
                  {urlError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}
