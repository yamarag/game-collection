export type PlatformColor =
  "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "violet" | "magenta" | "gray";

export type Platform = {
  id: string;
  name: string;
  shortLabel: string;
  color: PlatformColor;
  sortOrder: number;
};
