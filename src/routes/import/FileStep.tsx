import { useId } from "react";

// 最初の段：CSV を選ぶ
export function FileStep({
  error,
  onFile,
}: {
  error: string | null;
  onFile: (file: File) => void;
}) {
  const inputId = useId();
  return (
    <div className="grid gap-5">
      <div className="grid gap-2 text-[15px] leading-[1.8]">
        <p>スプレッドシートから書き出した CSV を選んでください。1行目は見出しにします。</p>
        <p className="text-sm text-muted-foreground">
          どの列がタイトル・機種・本数などかは、次の画面で選べます。文字コードは UTF-8 と Shift_JIS
          のどちらでも読めます。取り込めるのはソフトだけです。
        </p>
      </div>
      <div>
        <label
          htmlFor={inputId}
          className="inline-flex h-11 cursor-pointer items-center rounded-[10px] bg-primary px-5 text-[15px] text-primary-foreground outline-none focus-within:ring-3 focus-within:ring-ring/50 hover:bg-primary/90"
        >
          CSV ファイルを選ぶ
          <input
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) onFile(file);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-[10px] bg-destructive/8 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
