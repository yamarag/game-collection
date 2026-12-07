import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { AppShell } from "./AppShell";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="*"
          element={
            <AppShell>
              <Where />
            </AppShell>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

test("メニューの登録から /register に進み、今のページが分かる", async () => {
  renderAt("/");
  const nav = screen.getByRole("navigation", { name: "メニュー" });
  expect(screen.getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(screen.getByRole("link", { name: "登録" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/register");
  expect(screen.getByRole("link", { name: "登録" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
  expect(nav).toBeInTheDocument();
});

test("メニューの設定から /settings に進み、設定が選ばれる", async () => {
  renderAt("/");
  await userEvent.click(screen.getByRole("link", { name: "設定" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/settings");
  expect(screen.getByRole("link", { name: "設定" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
  expect(screen.getByRole("link", { name: "登録" })).not.toHaveAttribute("aria-current");
});

test("メニューの取り込みから /import に進む（幅の狭い画面では隠す）", async () => {
  renderAt("/");
  const link = screen.getByRole("link", { name: "取り込み" });
  expect(link).toHaveAttribute("href", "/import");
  expect(link).toHaveClass("max-[600px]:hidden");
  await userEvent.click(link);
  expect(screen.getByTestId("where")).toHaveTextContent("/import");
});
