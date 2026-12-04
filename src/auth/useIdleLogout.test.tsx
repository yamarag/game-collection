import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "@/App";
import { AuthProvider } from "./AuthProvider";
import { IDLE_TIMEOUT_MS, LAST_ACTIVITY_KEY, setIdleLogout } from "./idle";
import { TestCollectionProviders } from "@/test/collectionProviders";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";

const MIN = 60 * 1000;

type Options = Parameters<typeof createFakeClient>[1];

function renderApp(
  path: string,
  session: ReturnType<typeof fakeSession> | null,
  options?: Options,
) {
  const fake = createFakeClient(session, options);
  const view = render(
    <AuthProvider client={fake.client}>
      <MemoryRouter initialEntries={[path]}>
        <TestCollectionProviders>
          <AppRoutes />
        </TestCollectionProviders>
      </MemoryRouter>
    </AuthProvider>,
  );
  return { ...fake, ...view };
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  setIdleLogout(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  delete (document as unknown as Record<string, unknown>).visibilityState;
});

// 「コレクション」が見えても、監視（IdleWatcher の effect）はまだ始まっていないことがある（#8）。
// 始まる前に時計を進めたり表示に戻したりすると空振りする。setInterval を偽物にしたテストでは、
// 60秒ごとの確認が登録されたことを、監視が始まった印として待つ。
// Testing Library の waitFor は確認の間隔に setInterval を使い、偽物にすると繰り返さないので、
// 本物のタイマーで確認する vi.waitFor を使う。
async function waitForIdleWatcherWithFakeInterval() {
  await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
}

async function expectIdleLoginScreen() {
  expect(await screen.findByRole("heading", { name: "ログイン" })).toBeInTheDocument();
  expect(screen.getByText("1時間操作がなかったため、ログアウトしました")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "コレクション" })).not.toBeInTheDocument();
}

test("裏に回して61分後に表示に戻ると、その場で signOut して /login?reason=idle へ", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] }); // 時計は進めない。iPhone でタイマーが止まる状況
  const base = Date.now();
  let nowValue = base;
  vi.spyOn(Date, "now").mockImplementation(() => nowValue);
  const { auth } = renderApp("/", fakeSession());
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
  await waitForIdleWatcherWithFakeInterval();
  setVisibility("hidden");
  nowValue = base + 61 * MIN;
  expect(auth.signOut).not.toHaveBeenCalled();
  act(() => setVisibility("visible"));
  await expectIdleLoginScreen();
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

// #3：signOut の後始末が、session が null になった再描画より先に走っても、理由が消えない
test("ログアウト後の再描画が signOut の後始末より遅れても、理由つきのログイン画面へ", async () => {
  const base = Date.now();
  let nowValue = base;
  vi.spyOn(Date, "now").mockImplementation(() => nowValue);
  renderApp("/", fakeSession());
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
  // 見出しが見えても、監視（IdleWatcher の effect）はまだ始まっていないことがある。
  // 監視は始まるときに最後の操作の時刻を保存するので、それを待つ
  await waitFor(() => expect(localStorage.getItem(LAST_ACTIVITY_KEY)).not.toBeNull());
  setVisibility("hidden");
  nowValue = base + 61 * MIN;
  await act(async () => {
    setVisibility("visible");
    // act を抜けるまで React は再描画しない。その間に signOut の解決とタイマーを先に進める
    await new Promise((r) => setTimeout(r, 20));
  });
  await expectIdleLoginScreen();
});

test("60秒ごとの確認で時間切れになる", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const base = Date.now();
  let nowValue = base;
  vi.spyOn(Date, "now").mockImplementation(() => nowValue);
  const { auth } = renderApp("/", fakeSession());
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
  await waitForIdleWatcherWithFakeInterval();
  nowValue = base + IDLE_TIMEOUT_MS;
  await act(async () => {
    vi.advanceTimersByTime(60_000);
  });
  await expectIdleLoginScreen();
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

test("起動時に保存された最後の操作が古ければすぐログアウトし、保存値も消す", async () => {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 2 * 60 * MIN));
  const { auth } = renderApp("/", fakeSession());
  await expectIdleLoginScreen();
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(localStorage.getItem(LAST_ACTIVITY_KEY)).toBeNull();
});

test("操作があれば時間切れにならない（保存値も更新される）", async () => {
  const user = userEvent.setup();
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 59 * MIN));
  const { auth } = renderApp("/", fakeSession());
  await screen.findByRole("heading", { name: "コレクション" });
  await user.keyboard("a");
  expect(Number(localStorage.getItem(LAST_ACTIVITY_KEY))).toBeGreaterThan(Date.now() - 5_000);
  expect(auth.signOut).not.toHaveBeenCalled();
});

test("signOut がエラーを返しても、この端末はログアウトされ、他の端末は巻き込まない（local のみ・1回だけ）", async () => {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 2 * 60 * MIN));
  const { emit, auth } = renderApp("/", fakeSession(), {
    signOut: async () => {
      // auth-js の local スコープは、通信の前に手元のセッションを消して SIGNED_OUT を流す
      emit("SIGNED_OUT", null);
      return { error: new Error("server error") };
    },
  });
  await expectIdleLoginScreen();
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

// 未処理の拒否が出れば Vitest がテスト全体を失敗にする
test("signOut が例外を投げても（オフラインなど）、ログアウトされ、未処理の拒否も出ない", async () => {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 2 * 60 * MIN));
  const { emit, auth } = renderApp("/", fakeSession(), {
    signOut: async () => {
      emit("SIGNED_OUT", null);
      throw new Error("offline");
    },
  });
  await expectIdleLoginScreen();
  await new Promise((r) => setTimeout(r, 20));
  expect(auth.signOut).toHaveBeenCalledTimes(1);
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

test("アンマウントすると監視を止める", async () => {
  const addSpy = vi.spyOn(window, "addEventListener");
  const removeSpy = vi.spyOn(window, "removeEventListener");
  const { unmount } = renderApp("/", fakeSession());
  await screen.findByRole("heading", { name: "コレクション" });
  // 見出しが見えても、監視（IdleWatcher の effect）はまだ始まっていないことがある（#12）ので、
  // 操作の監視が登録されるのを待つ
  await waitFor(() =>
    expect(addSpy.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(["pointerdown", "keydown", "wheel", "touchstart"]),
    ),
  );
  unmount();
  const removed = removeSpy.mock.calls.map((c) => c[0]);
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
    expect(removed).toContain(type);
});

test("古い保存値が残っていても、ログイン直後にログアウトされない", async () => {
  const user = userEvent.setup();
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 2 * 60 * MIN));
  const { auth } = renderApp("/login", null);
  await user.type(await screen.findByLabelText("メールアドレス"), "me@example.com");
  await user.type(screen.getByLabelText("パスワード"), "pw");
  await user.click(screen.getByRole("button", { name: "ログイン" }));
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
  // 少し待っても、ログアウトされない
  await new Promise((r) => setTimeout(r, 50));
  await waitFor(() =>
    expect(screen.getByRole("heading", { name: "コレクション" })).toBeInTheDocument(),
  );
  expect(auth.signOut).not.toHaveBeenCalled();
});

test("自動ログアウトが終わった後にセッションが届いたら、/login?reason=idle にいても / へ進む", async () => {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - 2 * 60 * MIN));
  const { emit } = renderApp("/", fakeSession());
  await expectIdleLoginScreen();
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  act(() => emit("SIGNED_IN", fakeSession()));
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});
