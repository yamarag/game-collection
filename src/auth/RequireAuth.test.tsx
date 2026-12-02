import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "@/App";
import { AuthProvider, useAuth } from "./AuthProvider";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";

function renderApp(session: ReturnType<typeof fakeSession> | null) {
  const fake = createFakeClient(session);
  const view = render(
    <AuthProvider client={fake.client}>
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
  return { ...fake, ...view };
}

test("未ログインで / を開くとログイン画面へ", async () => {
  renderApp(null);
  expect(await screen.findByRole("heading", { name: "ログイン" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "コレクション" })).not.toBeInTheDocument();
});

test("ログイン済みなら / の中身が見える", async () => {
  renderApp(fakeSession());
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});

test("セッション確認中は何も描かない", async () => {
  const { container } = renderApp(null);
  expect(container).toBeEmptyDOMElement();
  await screen.findByRole("heading", { name: "ログイン" });
});

test("アンマウントで購読を解除する", async () => {
  const { unmount, unsubscribe } = renderApp(null);
  await screen.findByRole("heading", { name: "ログイン" });
  unmount();
  expect(unsubscribe).toHaveBeenCalled();
});

test("useAuth はプロバイダの外ではエラー", () => {
  function Probe() {
    useAuth();
    return null;
  }
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(() => render(<Probe />)).toThrow("useAuth は AuthProvider の中で使ってください");
  spy.mockRestore();
});
