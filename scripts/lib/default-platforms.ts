export type PlatformColor =
  "red" | "orange" | "yellow" | "green" | "aqua" | "blue" | "violet" | "magenta" | "gray";

export const DEFAULT_PLATFORMS: ReadonlyArray<{
  name: string;
  shortLabel: string;
  color: PlatformColor;
  sortOrder: number;
}> = [
  { name: "Nintendo Switch 2", shortLabel: "SW2", color: "red", sortOrder: 1 },
  { name: "Nintendo Switch", shortLabel: "SW", color: "red", sortOrder: 2 },
  { name: "PlayStation 5", shortLabel: "PS5", color: "blue", sortOrder: 3 },
  { name: "PlayStation 4", shortLabel: "PS4", color: "blue", sortOrder: 4 },
  { name: "PlayStation 3", shortLabel: "PS3", color: "blue", sortOrder: 5 },
  { name: "PlayStation 2", shortLabel: "PS2", color: "blue", sortOrder: 6 },
  { name: "PlayStation", shortLabel: "PS", color: "blue", sortOrder: 7 },
  { name: "PlayStation Vita", shortLabel: "Vita", color: "blue", sortOrder: 8 },
  { name: "PSP", shortLabel: "PSP", color: "blue", sortOrder: 9 },
  { name: "Xbox Series X|S", shortLabel: "XSX", color: "green", sortOrder: 10 },
  { name: "Xbox One", shortLabel: "XB1", color: "green", sortOrder: 11 },
  { name: "Xbox 360", shortLabel: "X360", color: "green", sortOrder: 12 },
  { name: "Wii U", shortLabel: "WiiU", color: "aqua", sortOrder: 13 },
  { name: "Wii", shortLabel: "Wii", color: "aqua", sortOrder: 14 },
  { name: "ニンテンドー3DS", shortLabel: "3DS", color: "red", sortOrder: 15 },
  { name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 16 },
  { name: "ゲームボーイアドバンス", shortLabel: "GBA", color: "violet", sortOrder: 17 },
  { name: "ゲームボーイ・ゲームボーイカラー", shortLabel: "GB", color: "violet", sortOrder: 18 },
  { name: "ニンテンドーゲームキューブ", shortLabel: "GC", color: "violet", sortOrder: 19 },
  { name: "NINTENDO64", shortLabel: "64", color: "orange", sortOrder: 20 },
  { name: "スーパーファミコン", shortLabel: "SFC", color: "violet", sortOrder: 21 },
  { name: "ファミリーコンピュータ", shortLabel: "FC", color: "red", sortOrder: 22 },
  { name: "メガドライブ", shortLabel: "MD", color: "magenta", sortOrder: 23 },
  { name: "セガサターン", shortLabel: "SS", color: "magenta", sortOrder: 24 },
  { name: "ドリームキャスト", shortLabel: "DC", color: "orange", sortOrder: 25 },
  { name: "PCエンジン", shortLabel: "PCE", color: "orange", sortOrder: 26 },
  { name: "Steam（PC）", shortLabel: "Steam", color: "gray", sortOrder: 27 },
  { name: "Epic Games Store（PC）", shortLabel: "Epic", color: "gray", sortOrder: 28 },
  { name: "Battle.net（PC）", shortLabel: "BNet", color: "gray", sortOrder: 29 },
  { name: "その他", shortLabel: "他", color: "gray", sortOrder: 30 },
];
