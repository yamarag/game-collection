import { render, screen } from "@testing-library/react";
import type { Platform } from "@/collection/types";
import { ConditionMeter } from "./ConditionMeter";
import { CoverArt } from "./CoverArt";
import { PlatformBadge } from "./PlatformBadge";

const sw: Platform = {
  id: "p",
  name: "Nintendo Switch",
  shortLabel: "SW",
  color: "red",
  sortOrder: 2,
};
const ps5: Platform = {
  id: "q",
  name: "PlayStation 5",
  shortLabel: "PS5",
  color: "blue",
  sortOrder: 3,
};

test("状態メーターは数字と言葉を出し、点は読み上げない", () => {
  render(<ConditionMeter condition={4} />);
  expect(screen.getByText("4 良い")).toBeInTheDocument();
  expect(document.querySelectorAll("[aria-hidden='true'] > *")).toHaveLength(5);
});

test("機種バッジは略称を出し、正式名を title に持つ", () => {
  render(<PlatformBadge platform={sw} />);
  const badge = screen.getByText("SW");
  expect(badge).toHaveAttribute("title", "Nintendo Switch");
  expect(badge.style.background).toBe("var(--pf-red)");
});

test("代わりの表示はタイトルと略称を出す", () => {
  render(<CoverArt title="海底都市アトラ" platform={ps5} />);
  expect(screen.getByText("海底都市アトラ")).toBeInTheDocument();
  expect(screen.getByText("PS5")).toBeInTheDocument();
});
