import type { Collection, Condition, Platform } from "./types";

export const platforms: Platform[] = [
  { id: "steam", name: "Steam", shortLabel: "Steam", color: "gray", sortOrder: 3 },
  { id: "sw", name: "Nintendo Switch", shortLabel: "Switch", color: "red", sortOrder: 1 },
  { id: "ps4", name: "PlayStation 4", shortLabel: "PS4", color: "blue", sortOrder: 2 },
];

type CopySpec = { condition?: Condition | null; format?: "package" | "download"; at?: string };
type EditionSpec = { pf: string; copies: number | CopySpec[] };

export function work(
  id: string,
  title: string,
  editions: EditionSpec[],
  createdAt = "2026-01-01T00:00:00Z",
) {
  return {
    id,
    title,
    createdAt,
    editions: editions.map((e, i) => {
      const specs: CopySpec[] =
        typeof e.copies === "number" ? Array.from({ length: e.copies }, () => ({})) : e.copies;
      return {
        id: `${id}-e${i}`,
        workId: id,
        platformId: e.pf,
        editionName: null,
        jan: null,
        copies: specs.map((c, j) => ({
          id: `${id}-e${i}-c${j}`,
          editionId: `${id}-e${i}`,
          format: c.format ?? "package",
          condition: c.format === "download" ? null : (c.condition ?? 3),
          hasBox: c.format === "download" ? null : true,
          hasManual: c.format === "download" ? null : false,
          memo: "",
          createdAt: c.at ?? "2026-01-01T00:00:00Z",
        })),
      };
    }),
  };
}

export function collection(
  works: Collection["works"],
  consoleModels: Collection["consoleModels"] = [],
): Collection {
  return { platforms, works, consoleModels, wishlistEditionIds: [] };
}
