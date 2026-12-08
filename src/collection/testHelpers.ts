import type {
  Collection,
  Condition,
  ConsoleModel,
  ConsoleUnit,
  Copy,
  Edition,
  Platform,
  Work,
} from "./types";

export const platforms: Platform[] = [
  { id: "steam", name: "Steam", shortLabel: "Steam", color: "gray", sortOrder: 3 },
  { id: "sw", name: "Nintendo Switch", shortLabel: "Switch", color: "red", sortOrder: 1 },
  { id: "ps4", name: "PlayStation 4", shortLabel: "PS4", color: "blue", sortOrder: 2 },
];

// テストの見本を作る関数。fetchCollection が必ず埋める項目（画像など）は既定の値で埋め、
// テストに関係する項目だけを渡せばよいようにする
const AT = "2026-01-01T00:00:00Z";

export const makeCopy = (c: Pick<Copy, "id" | "editionId"> & Partial<Copy>): Copy => ({
  format: "package",
  condition: 3,
  hasBox: true,
  hasManual: false,
  memo: "",
  createdAt: AT,
  photos: [],
  ...c,
});

export const makeEdition = (
  e: Pick<Edition, "id" | "workId" | "platformId"> & Partial<Edition>,
): Edition => ({ editionName: null, jan: null, imageKey: null, copies: [], ...e });

export const makeWork = (w: Pick<Work, "id" | "title"> & Partial<Work>): Work => ({
  coverImageKey: null,
  createdAt: AT,
  editions: [],
  ...w,
});

export const makeConsoleUnit = (
  u: Pick<ConsoleUnit, "id" | "consoleModelId"> & Partial<ConsoleUnit>,
): ConsoleUnit => ({
  condition: 3,
  hasBox: true,
  hasManual: false,
  hasAccessories: false,
  memo: "",
  createdAt: AT,
  photos: [],
  ...u,
});

export const makeConsoleModel = (
  m: Pick<ConsoleModel, "id" | "platformId"> & Partial<ConsoleModel>,
): ConsoleModel => ({
  modelNumber: null,
  colorEdition: null,
  jan: null,
  imageKey: null,
  units: [],
  ...m,
});

type CopySpec = { condition?: Condition | null; format?: "package" | "download"; at?: string };
type EditionSpec = { pf: string; copies: number | CopySpec[] };

export function work(id: string, title: string, editions: EditionSpec[], createdAt = AT): Work {
  return makeWork({
    id,
    title,
    createdAt,
    editions: editions.map((e, i) => {
      const specs: CopySpec[] =
        typeof e.copies === "number" ? Array.from({ length: e.copies }, () => ({})) : e.copies;
      return makeEdition({
        id: `${id}-e${i}`,
        workId: id,
        platformId: e.pf,
        copies: specs.map((c, j) =>
          makeCopy({
            id: `${id}-e${i}-c${j}`,
            editionId: `${id}-e${i}`,
            format: c.format ?? "package",
            condition: c.format === "download" ? null : (c.condition ?? 3),
            hasBox: c.format === "download" ? null : true,
            hasManual: c.format === "download" ? null : false,
            createdAt: c.at ?? AT,
          }),
        ),
      });
    }),
  });
}

export function collection(
  works: Collection["works"],
  consoleModels: Collection["consoleModels"] = [],
): Collection {
  return { platforms, works, consoleModels, wishlistEditionIds: [] };
}
