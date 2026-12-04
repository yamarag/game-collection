import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppShell } from "./AppShell";

test.each([
  ["/", "一覧"],
  ["/works/w1", "一覧"],
  ["/consoles/m1", "一覧"],
  ["/settings", "設定"],
])("%s では %s が選ばれている", (path, current) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell />
    </MemoryRouter>,
  );
  const nav = screen.getByRole("navigation", { name: "画面" });
  expect(nav).toBeInTheDocument();
  expect(screen.getByRole("link", { name: current })).toHaveAttribute("aria-current", "page");
  const other = current === "一覧" ? "設定" : "一覧";
  expect(screen.getByRole("link", { name: other })).not.toHaveAttribute("aria-current");
});

test("「一覧」は / へ、「設定」は /settings へ", () => {
  render(
    <MemoryRouter>
      <AppShell />
    </MemoryRouter>,
  );
  expect(screen.getByRole("link", { name: "一覧" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: "設定" })).toHaveAttribute("href", "/settings");
});
