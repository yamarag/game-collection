import { collection, platforms, work } from "@/collection/testHelpers";
import type { ConsoleModel } from "@/collection/types";
import {
  labelLength,
  platformUsage,
  shouldWarnRename,
  usageText,
  validatePlatformInput,
} from "./platformForm";

const input = (name: string, shortLabel: string) => ({ name, shortLabel, color: "blue" as const });

test("前後の空白だけ違う同じ名前は重複", () =>
  expect(validatePlatformInput(input("  PlayStation 4 ", "PS4"), platforms).name).toBe(
    "同じ名前の機種がすでにあります",
  ));

test("編集のとき、自分の今の名前のままなら重複にしない", () => {
  const others = platforms.filter((p) => p.id !== "ps4");
  expect(validatePlatformInput(input("PlayStation 4", "PS4"), others)).toEqual({});
});

test("空の名前・41文字の名前・空の略称・7文字の略称はエラー", () => {
  expect(validatePlatformInput(input("  ", "A"), [])).toEqual({ name: "名前を入れてください" });
  expect(validatePlatformInput(input("あ".repeat(41), "A"), [])).toEqual({
    name: "名前は40文字までです",
  });
  expect(validatePlatformInput(input("A", " "), [])).toEqual({
    shortLabel: "略称を入れてください",
  });
  expect(validatePlatformInput(input("A", "ABCDEFG"), [])).toEqual({
    shortLabel: "略称は6文字までです",
  });
});

test("6文字ちょうどの略称と40文字ちょうどの名前は通る", () => {
  expect(validatePlatformInput(input("あ".repeat(40), "ABCDEF"), [])).toEqual({});
});

test("略称は見た目の文字数で数える（絵文字や結合文字も1文字）", () => {
  expect(labelLength("ＰＳ５✨")).toBe(4);
  expect(labelLength(" が ")).toBe(1);
  expect(labelLength("👨‍👩‍👧")).toBe(1);
});

test("shouldWarnRename：初期値の名前を変えるときだけ true", () => {
  expect(shouldWarnRename("Nintendo Switch", "Switch")).toBe(true);
  expect(shouldWarnRename("Nintendo Switch", " Nintendo Switch ")).toBe(false);
  expect(shouldWarnRename("自作の機種", "別の名前")).toBe(false);
});

const model = (id: string, platformId: string, units: number): ConsoleModel => ({
  id,
  platformId,
  modelNumber: null,
  colorEdition: null,
  jan: null,
  units: Array.from({ length: units }, (_, i) => ({
    id: `${id}-u${i}`,
    consoleModelId: id,
    condition: 3,
    hasBox: true,
    hasManual: true,
    hasAccessories: true,
    memo: "",
    createdAt: "2026-01-01T00:00:00Z",
  })),
});

test("platformUsage は機種ごとにソフトの本数とゲーム機の台数を数える", () => {
  const usage = platformUsage(
    collection(
      [
        work("w1", "A", [
          { pf: "sw", copies: 2 },
          { pf: "ps4", copies: 1 },
        ]),
        work("w2", "B", [{ pf: "sw", copies: 3 }]),
      ],
      [model("m1", "sw", 2), model("m2", "steam", 1)],
    ),
  );
  expect(usage.get("sw")).toEqual({ copies: 5, units: 2 });
  expect(usage.get("ps4")).toEqual({ copies: 1, units: 0 });
  expect(usage.get("steam")).toEqual({ copies: 0, units: 1 });
  expect(usage.get("unknown")).toBeUndefined();
});

test("usageText の4通り", () => {
  expect(usageText({ copies: 41, units: 2 })).toBe("ソフト 41本・ゲーム機 2台");
  expect(usageText({ copies: 6, units: 0 })).toBe("ソフト 6本");
  expect(usageText({ copies: 0, units: 1 })).toBe("ゲーム機 1台");
  expect(usageText({ copies: 0, units: 0 })).toBe("まだ使っていません");
  expect(usageText(undefined)).toBe("まだ使っていません");
});
