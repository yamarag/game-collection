export type Condition = 1 | 2 | 3 | 4 | 5;

export const CONDITION_LABELS: Record<Condition, string> = {
  5: "新品同様",
  4: "良い",
  3: "普通",
  2: "傷・汚れあり",
  1: "難あり",
};
