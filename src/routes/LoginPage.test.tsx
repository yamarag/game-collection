import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "@/App";
import { AuthProvider } from "@/auth/AuthProvider";
import { TestCollectionProviders } from "@/test/collectionProviders";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";

type Options = Parameters<typeof createFakeClient>[1];

function renderLogin(
  path = "/login",
  session: ReturnType<typeof fakeSession> | null = null,
  options?: Options,
) {
  const fake = createFakeClient(session, options);
  render(
    <AuthProvider client={fake.client}>
      <MemoryRouter initialEntries={[path]}>
        <TestCollectionProviders>
          <AppRoutes />
        </TestCollectionProviders>
      </MemoryRouter>
    </AuthProvider>,
  );
  return fake;
}

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  email: string,
  password: string,
) {
  await user.type(await screen.findByLabelText("メールアドレス"), email);
  await user.type(screen.getByLabelText("パスワード"), password);
  await user.click(screen.getByRole("button", { name: "ログイン" }));
}

test("新規登録やパスワード再設定への導線がない", async () => {
  renderLogin();
  await screen.findByLabelText("メールアドレス");
  expect(screen.queryByText(/新規登録|アカウントを作成|パスワードを忘れ/)).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
});

test("失敗すると『メールアドレスかパスワードが違います』と出て、再度押せる", async () => {
  const user = userEvent.setup();
  const { auth } = renderLogin("/login", null, {
    signInWithPassword: async () => ({ error: new Error("Invalid login credentials") }),
  });
  await fillAndSubmit(user, "me@example.com", "wrong");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "メールアドレスかパスワードが違います",
  );
  expect(screen.getByRole("button", { name: "ログイン" })).toBeEnabled();
  expect(auth.signInWithPassword).toHaveBeenCalledTimes(1);
});

test("前後の空白と大文字を含むメールでもログインでき、/ へ移る", async () => {
  const user = userEvent.setup();
  const { auth } = renderLogin();
  await fillAndSubmit(user, " Me@Example.com ", "Secret pass");
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
  expect(auth.signInWithPassword).toHaveBeenCalledWith({
    email: "me@example.com",
    password: "Secret pass",
  });
});

test("?reason=idle で来たら案内が出る（エラー表示ではない）", async () => {
  renderLogin("/login?reason=idle");
  expect(
    await screen.findByText("1時間操作がなかったため、ログアウトしました"),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("送信中はボタンを押せず、二重に送らない", async () => {
  const user = userEvent.setup();
  let resolve!: (v: { error: unknown }) => void;
  const { auth } = renderLogin("/login", null, {
    signInWithPassword: () => new Promise((r) => (resolve = r)),
  });
  await fillAndSubmit(user, "me@example.com", "pw");
  await waitFor(() => expect(screen.getByRole("button", { name: "ログイン" })).toBeDisabled());
  await user.click(screen.getByRole("button", { name: "ログイン" }));
  await user.type(screen.getByLabelText("パスワード"), "{Enter}");
  expect(auth.signInWithPassword).toHaveBeenCalledTimes(1);
  resolve({ error: new Error("x") });
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});

test("ログイン済みで /login を開くと / へ移る", async () => {
  renderLogin("/login", fakeSession());
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});

test("メールとパスワードの入力欄は必須", async () => {
  renderLogin();
  expect(await screen.findByLabelText("メールアドレス")).toBeRequired();
  expect(screen.getByLabelText("パスワード")).toBeRequired();
});

test("signInWithPassword が例外を投げても、エラーが出てボタンが戻る", async () => {
  const user = userEvent.setup();
  renderLogin("/login", null, {
    signInWithPassword: async () => {
      throw new Error("network down");
    },
  });
  await fillAndSubmit(user, "me@example.com", "pw");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "メールアドレスかパスワードが違います",
  );
  expect(screen.getByRole("button", { name: "ログイン" })).toBeEnabled();
});
