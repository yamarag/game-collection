import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Platform } from "@/collection/types";
import { ConditionMeter } from "./ConditionMeter";
import { CoverArt } from "./CoverArt";
import { PhotoStrip } from "./PhotoStrip";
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

test("表紙は画像の URL があれば画像を出し、読み込みに失敗したら代わりの表示に戻す", () => {
  const { container } = render(
    <CoverArt title="星降る丘" platform={sw} imageUrl="https://r2.test/t/k1" />,
  );
  const img = container.querySelector("img");
  expect(img).toHaveAttribute("src", "https://r2.test/t/k1");
  expect(img).toHaveAttribute("alt", "");
  expect(screen.queryByText("星降る丘")).not.toBeInTheDocument();
  fireEvent.error(img!);
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("星降る丘")).toBeInTheDocument();
});

test("写真を小さく並べ、押すと元画像を出す。写真がなければ何も出さない", async () => {
  const urls = new Map([
    ["p1", { original: "https://r2.test/p1", thumb: "https://r2.test/t/p1" }],
    ["p2", { original: "https://r2.test/p2", thumb: "https://r2.test/t/p2" }],
  ]);
  const { container, rerender } = render(
    <PhotoStrip
      photos={[
        { id: "a", imageKey: "p1" },
        { id: "b", imageKey: "p2" },
      ]}
      urls={urls}
    />,
  );
  expect(screen.getByRole("img", { name: "写真2" })).toHaveAttribute("src", "https://r2.test/t/p2");
  await userEvent.click(screen.getByRole("button", { name: "写真2を大きく見る" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("img", { name: "写真2" })).toHaveAttribute(
    "src",
    "https://r2.test/p2",
  );
  await userEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  rerender(<PhotoStrip photos={[]} urls={urls} />);
  expect(container).toBeEmptyDOMElement();
});

test("CoverArt の mini は代わりの表示にタイトルを出さず略称だけ", () => {
  render(<CoverArt title="星降る丘" platform={sw} size="mini" />);
  expect(screen.queryByText("星降る丘")).not.toBeInTheDocument();
  expect(screen.getByText("SW")).toBeInTheDocument();
});
