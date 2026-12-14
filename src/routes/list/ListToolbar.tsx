import { useState, type ReactNode } from "react";
import type { ListSort } from "@/collection/shelf";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const SORTS: { value: ListSort; label: string }[] = [
  { value: "title", label: "タイトル順" },
  { value: "newest", label: "登録が新しい順" },
];

export function ListToolbar({
  q,
  onQueryChange,
  sort,
  onSortChange,
  total,
  filterButton,
}: {
  q: string;
  onQueryChange: (q: string) => void;
  sort: ListSort;
  onSortChange: (sort: ListSort) => void;
  total: number | null;
  /** 探す欄の右に置くもの（600px 未満の「絞り込み」ボタン） */
  filterButton?: ReactNode;
}) {
  // 入力中の文字は手元に持つ。URL の更新を待たずに表示するので、打っている途中で
  // カーソルが飛んだり文字が消えたりしない。URL の q が外から変わったときだけ合わせる
  const [text, setText] = useState(q);
  const [seenQ, setSeenQ] = useState(q);
  if (q !== seenQ) {
    setSeenQ(q);
    if (q !== (text.trim() === "" ? "" : text)) setText(q);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* 600px 未満は探す欄と「絞り込み」で1行を使い、並び順と作品数をそろえて次の行に置く */}
      <div className="flex min-w-0 flex-[1_1_280px] items-center gap-3 max-[600px]:basis-full">
        <Input
          type="search"
          aria-label="タイトルで探す"
          placeholder="タイトルで探す"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onQueryChange(e.target.value);
          }}
          className="h-11 min-w-0 flex-1 rounded-xl bg-background px-3.5 text-base md:text-base dark:bg-background"
        />
        {filterButton}
      </div>
      <ToggleGroup
        type="single"
        aria-label="並び順"
        value={sort}
        onValueChange={(v) => {
          if (v === "title" || v === "newest") onSortChange(v);
        }}
        spacing={0.5}
        className="rounded-xl border p-[3px]"
      >
        {SORTS.map((s) => (
          <ToggleGroupItem
            key={s.value}
            value={s.value}
            className="h-9 rounded-[9px] px-3 text-sm font-normal text-muted-foreground data-[state=on]:bg-selection-soft data-[state=on]:font-medium data-[state=on]:text-selection"
          >
            {s.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="min-w-[5em] text-right text-sm text-muted-foreground tabular-nums">
        {total === null ? "" : `${total}作品`}
      </span>
    </div>
  );
}
