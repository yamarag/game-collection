import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router";
import { TestRouter } from "@/test/TestRouter";
import { AppShell } from "./AppShell";

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function renderAt(path: string) {
  render(
    <TestRouter initialEntries={[path]}>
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
    </TestRouter>,
  );
}

const menu = () => within(screen.getByRole("navigation", { name: "メニュー" }));
const tabs = () => within(screen.getByRole("navigation", { name: "タブ" }));

test("メニューの登録から /register に進み、今のページが分かる", async () => {
  renderAt("/");
  expect(menu().getByRole("link", { name: "一覧" })).toHaveAttribute("aria-current", "page");
  await userEvent.click(menu().getByRole("link", { name: "登録" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/register");
  expect(menu().getByRole("link", { name: "登録" })).toHaveAttribute("aria-current", "page");
  expect(menu().getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
});

test("メニューの設定から /settings に進み、設定が選ばれる", async () => {
  renderAt("/");
  await userEvent.click(menu().getByRole("link", { name: "設定" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/settings");
  expect(menu().getByRole("link", { name: "設定" })).toHaveAttribute("aria-current", "page");
  expect(menu().getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
  expect(menu().getByRole("link", { name: "登録" })).not.toHaveAttribute("aria-current");
});

test("上部のメニューに一覧・検索・購入予定・登録・設定・取り込みが並ぶ", async () => {
  renderAt("/");
  expect(
    menu()
      .getAllByRole("link")
      .map((l) => l.textContent),
  ).toEqual(["一覧", "検索", "購入予定", "登録", "設定", "取り込み"]);
  await userEvent.click(menu().getByRole("link", { name: "検索" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/search");
  await userEvent.click(menu().getByRole("link", { name: "購入予定" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/wishlist");
});

test("下のタブにも同じ行き先があり、今の画面が分かる", async () => {
  renderAt("/wishlist/new");
  expect(
    tabs()
      .getAllByRole("link")
      .map((l) => l.textContent),
  ).toEqual(["検索", "購入予定", "登録", "一覧", "設定"]);
  expect(tabs().getByRole("link", { name: "購入予定" })).toHaveAttribute("aria-current", "page");
  expect(tabs().getByRole("link", { name: "一覧" })).not.toHaveAttribute("aria-current");
  await userEvent.click(tabs().getByRole("link", { name: "検索" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/search");
  expect(tabs().getByRole("link", { name: "検索" })).toHaveAttribute("aria-current", "page");
  expect(tabs().getByRole("link", { name: "購入予定" })).not.toHaveAttribute("aria-current");
});

test("「買った」の登録の画面では、登録が選ばれる", () => {
  renderAt("/register?wishlist=w1");
  expect(tabs().getByRole("link", { name: "登録" })).toHaveAttribute("aria-current", "page");
  expect(menu().getByRole("link", { name: "登録" })).toHaveAttribute("aria-current", "page");
  expect(tabs().getByRole("link", { name: "購入予定" })).not.toHaveAttribute("aria-current");
});

test("上のメニューの取り込みから /import に進む（PC 向けなので下のタブには出さない）", async () => {
  renderAt("/");
  expect(tabs().queryByRole("link", { name: "取り込み" })).not.toBeInTheDocument();
  const link = menu().getByRole("link", { name: "取り込み" });
  expect(link).toHaveAttribute("href", "/import");
  await userEvent.click(link);
  expect(screen.getByTestId("where")).toHaveTextContent("/import");
});
