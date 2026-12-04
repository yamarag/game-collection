// items の from 番目を to 番目へ動かした新しい配列を返す。範囲外なら同じ並びの写しを返す
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < items.length;
  if (!inRange(from) || !inRange(to) || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
