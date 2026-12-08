import { useRef, useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BlobImage } from "@/images/BlobImage";
import { Field } from "@/routes/detail/CopyDialog";

const ACTION = "h-10 flex-1 rounded-[10px] px-3.5 font-normal";

export type SavedPhoto = { id: string; url: string | undefined };

// 新しい写真は file、保存済みの写真は url（署名つきURL。未定なら空の枠）で出す
function Thumb({
  file,
  url,
  index,
  onRemove,
  disabled = false,
}: {
  file?: Blob;
  url?: string;
  index: number;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <li className="relative aspect-square overflow-hidden rounded-[8px] bg-muted">
      {file ? (
        <BlobImage blob={file} alt={`写真${index + 1}`} className="h-full w-full object-cover" />
      ) : (
        url && <img src={url} alt={`写真${index + 1}`} className="h-full w-full object-cover" />
      )}
      <button
        type="button"
        aria-label={`写真${index + 1}を外す`}
        disabled={disabled}
        onClick={onRemove}
        className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-background/90 text-foreground shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <XIcon className="size-4" aria-hidden />
      </button>
    </li>
  );
}

// 状態の写真を選ぶ（縮小は保存のときに行う）。disabledReason があれば押せず、理由を出す
export function PhotoPicker({
  value,
  onChange,
  max,
  disabledReason,
  saved = [],
  onRemoveSaved,
}: {
  value: File[];
  onChange: (files: File[]) => void;
  max: number;
  disabledReason: string | null;
  // すでに保存してある写真（詳細画面の編集で使う）。新しい写真より先に並べる
  saved?: SavedPhoto[];
  onRemoveSaved?: (id: string) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const [overflow, setOverflow] = useState(false);
  const disabled = disabledReason !== null;
  const count = saved.length + value.length;
  const full = count >= max;

  const add = (list: FileList | null) => {
    const files = [...(list ?? [])];
    const room = max - count;
    setOverflow(files.length > room);
    onChange([...value, ...files.slice(0, Math.max(room, 0))]);
  };
  const input = (ref: typeof cameraRef, label: string, extra: object) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      aria-label={label}
      className="hidden"
      disabled={disabled || full}
      onChange={(e) => {
        add(e.target.files);
        e.target.value = "";
      }}
      {...extra}
    />
  );

  return (
    <Field label={`写真（${count}/${max}）`}>
      {(labelId) => (
        <div role="group" aria-labelledby={labelId} className="grid gap-3">
          {count > 0 && (
            <ul className="grid grid-cols-5 gap-2">
              {saved.map((photo, i) => (
                <Thumb
                  key={photo.id}
                  url={photo.url}
                  index={i}
                  disabled={disabled}
                  onRemove={() => {
                    setOverflow(false);
                    onRemoveSaved?.(photo.id);
                  }}
                />
              ))}
              {value.map((file, i) => (
                <Thumb
                  // 同じファイルを2回選んでも別の写真として並べるので、位置で区別する
                  key={i}
                  file={file}
                  index={saved.length + i}
                  disabled={disabled}
                  onRemove={() => {
                    setOverflow(false);
                    onChange(value.filter((_, j) => j !== i));
                  }}
                />
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className={ACTION}
              disabled={disabled || full}
              onClick={() => cameraRef.current?.click()}
            >
              撮影する
            </Button>
            {input(cameraRef, "撮影する", { capture: "environment" })}
            <Button
              type="button"
              variant="outline"
              className={ACTION}
              disabled={disabled || full}
              onClick={() => pickRef.current?.click()}
            >
              写真を選ぶ
            </Button>
            {input(pickRef, "写真を選ぶ", { multiple: true })}
          </div>
          {disabledReason ? (
            <p className="text-sm text-muted-foreground">{disabledReason}</p>
          ) : (
            overflow && <p className="text-sm text-muted-foreground">写真は{max}枚までです</p>
          )}
        </div>
      )}
    </Field>
  );
}
