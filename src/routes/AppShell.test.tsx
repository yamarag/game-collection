import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { AppShell } from "./AppShell";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

test("メニューの登録から /register に進み、今のページが分かる", async () => {
  render(
    <MemoryRouter initialEntries={["/"]}>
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
  const nav = screen.getByRole("navigation", { name: "メニュー" });
  expect(screen.getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(screen.getByRole("link", { name: "登録" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/register");
  expect(screen.getByRole("link", { name: "登録" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
  expect(nav).toBeInTheDocument();
});
