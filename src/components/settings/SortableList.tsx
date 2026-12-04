import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDownIcon, ChevronUpIcon, GripVerticalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props<T> = {
  items: readonly T[];
  getId(item: T): string;
  getLabel(item: T): string;
  renderItem(item: T, index: number): ReactNode;
  renderActions?(item: T): ReactNode;
  onMove(from: number, to: number): void;
  label: string;
};

type Direction = "up" | "down";

// ドラッグは縦方向だけに動かす
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 並べ替えの一覧。各行をドラッグの持ち手か「上へ」「下へ」のボタンで動かす。
// 動かした結果は onMove(元の位置, 新しい位置) で知らせるだけで、並びは使う側が持つ。
export function SortableList<T>({
  items,
  getId,
  getLabel,
  renderItem,
  renderActions,
  onMove,
  label,
}: Props<T>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(getId);
  const labelOf = (id: string | number) => {
    const item = items.find((i) => getId(i) === id);
    return item ? getLabel(item) : "";
  };
  const positionOf = (id: string | number | undefined) =>
    id === undefined ? 0 : ids.indexOf(String(id)) + 1;

  // ボタンで動かした後、動いた行のボタンにフォーカスを戻す
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<{ id: string; direction: Direction } | null>(null);
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const same = buttons.current.get(`${pending.id}:${pending.direction}`);
    const other = buttons.current.get(
      `${pending.id}:${pending.direction === "up" ? "down" : "up"}`,
    );
    (same && !same.disabled ? same : other)?.focus();
  }, [items]);

  const move = (index: number, direction: Direction) => {
    const to = direction === "up" ? index - 1 : index + 1;
    if (to < 0 || to >= items.length) return;
    pendingFocus.current = { id: ids[index], direction };
    onMove(index, to);
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `${labelOf(active.id)}を持ち上げました。`,
    onDragOver: ({ active, over }) =>
      over ? `${labelOf(active.id)}を${positionOf(over.id)}番目へ動かします。` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${labelOf(active.id)}を${positionOf(over.id)}番目に置きました。`
        : `${labelOf(active.id)}を置きました。`,
    onDragCancel: ({ active }) => `${labelOf(active.id)}の移動をやめました。`,
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "スペースキーで持ち上げ、上下の矢印キーで動かし、もう一度スペースキーで置きます。Escキーでやめます。",
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol aria-label={label} className="overflow-hidden rounded-xl border">
          {items.map((item, index) => (
            <SortableRow
              key={ids[index]}
              id={ids[index]}
              label={getLabel(item)}
              first={index === 0}
              last={index === items.length - 1}
              onMove={(direction) => move(index, direction)}
              registerButton={(direction, el) => {
                const key = `${ids[index]}:${direction}`;
                if (el) buttons.current.set(key, el);
                else buttons.current.delete(key);
              }}
              actions={renderActions?.(item)}
            >
              {renderItem(item, index)}
            </SortableRow>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  id,
  label,
  first,
  last,
  onMove,
  registerButton,
  actions,
  children,
}: {
  id: string;
  label: string;
  first: boolean;
  last: boolean;
  onMove(direction: Direction): void;
  registerButton(direction: Direction, el: HTMLButtonElement | null): void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: prefersReducedMotion() ? undefined : transition,
      }}
      className={cn(
        "flex min-h-14 items-center gap-3 border-t bg-card py-1.5 pr-2.5 pl-1.5 first:border-t-0 max-[600px]:gap-2 max-[600px]:pr-1.5",
        isDragging &&
          "relative z-10 rounded-xl shadow-[0_10px_28px_rgba(0,0,0,0.18)] outline-2 -outline-offset-2 outline-selection",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`${label}をドラッグして並べ替え`}
        aria-roledescription="並べ替えできる項目"
        className="grid h-11 w-8 flex-none cursor-grab touch-none place-items-center rounded-lg text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
      >
        <GripVerticalIcon aria-hidden="true" className="size-4" />
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
      <div className="flex flex-none items-center gap-1">
        <Button
          ref={(el) => registerButton("up", el)}
          type="button"
          variant="outline"
          className="size-10 rounded-[10px] max-[600px]:w-9"
          aria-label={`${label}を上へ`}
          disabled={first}
          onClick={() => onMove("up")}
        >
          <ChevronUpIcon aria-hidden="true" />
        </Button>
        <Button
          ref={(el) => registerButton("down", el)}
          type="button"
          variant="outline"
          className="size-10 rounded-[10px] max-[600px]:w-9"
          aria-label={`${label}を下へ`}
          disabled={last}
          onClick={() => onMove("down")}
        >
          <ChevronDownIcon aria-hidden="true" />
        </Button>
        {actions}
      </div>
    </li>
  );
}
