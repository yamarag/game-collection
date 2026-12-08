import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import type { LookupResponse } from "../../relay/src/api-types";
import { AuthProvider } from "@/auth/AuthProvider";
import type { CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import type { Collection, Platform } from "@/collection/types";
import { RelayError, type RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import {
  SettingsApiProvider,
  sourcePriorityQuery,
  useSaveSourcePriority,
} from "@/settings/SettingsApiContext";
import type { SourceId } from "@/settings/sources";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import { deferred, fakeSettingsApi } from "@/test/settingsProviders";
import { ImportSessionProvider, useImportSession } from "./ImportSessionContext";

const platforms: Platform[] = [
  { id: "ds", name: "ニンテンドーDS", shortLabel: "DS", color: "red", sortOrder: 1 },
];
const csv = "ds/3ds,タイトル,パッケージ,本数,備考\nDS,星,○,2,\nDS,月,,,\n";
const emptyCollection: Collection = {
  platforms,
  works: [],
  consoleModels: [],
  wishlistEditionIds: [],
};
const notFound: LookupResponse = {
  candidates: [],
  attempts: [{ source: "yahoo", status: "empty" }],
};

function fakeApi() {
  return {
    fetchCollection: vi.fn(async () => emptyCollection),
    registerSoftware: vi.fn(async () => ({ workId: "w", editionId: "e" })),
  };
}

function fakeRelay(lookup: RelayApi["lookup"] = async () => notFound) {
  return {
    lookup: vi.fn(lookup),
    fetchImage: vi.fn(),
    uploadImage: vi.fn(),
    signImages: vi.fn(),
    backupStatus: vi.fn(),
  } satisfies RelayApi;
}

const holder = {} as { session: ReturnType<typeof useImportSession> };
function Probe() {
  const current = useImportSession();
  useEffect(() => {
    holder.session = current;
  });
  const { state } = current;
  return (
    <p>
      {state.step === "review"
        ? `${state.phase}:${Object.keys(state.lookups).length}:${state.message ?? ""}`
        : state.step}
    </p>
  );
}

function setup(opts: { relay?: RelayApi | null } = {}) {
  const api = fakeApi();
  const settings = fakeSettingsApi(["yahoo", "rakuten", "igdb"]).api;
  const relay = opts.relay === undefined ? fakeRelay() : opts.relay;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const fake = createFakeClient(fakeSession());
  const client = fake.client;
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={client}>
        <CollectionApiProvider api={api as unknown as CollectionApi}>
          <SettingsApiProvider api={settings}>
            <RelayApiProvider api={relay}>
              <ImportSessionProvider>{children}</ImportSessionProvider>
            </RelayApiProvider>
          </SettingsApiProvider>
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  const view = render(
    <Wrapper>
      <Probe />
    </Wrapper>,
  );
  return { api, relay, settings, queryClient, view, Wrapper, emit: fake.emit };
}

async function loadAndStart() {
  await act(() => holder.session.chooseFile(new File([csv], "games.csv"), platforms));
  await act(async () => holder.session.start(platforms));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
});
afterEach(() => {
  vi.useRealTimers();
});

test("問い合わせは fetchSourcePriority の順で、1行ずつ進む", async () => {
  const { settings, relay } = setup();
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(1);
  expect(relay!.lookup).toHaveBeenCalledTimes(1);
  expect(relay!.lookup).toHaveBeenCalledWith({
    title: "星",
    platform: "ニンテンドーDS",
    sources: ["yahoo", "rakuten", "igdb"],
  });
  expect(screen.getByText("lookup:1:")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(relay!.lookup).toHaveBeenCalledTimes(2);
  expect(screen.getByText("ready:2:")).toBeInTheDocument();
});

test("取得元の順を読めなければ、既定の順で問い合わせる", async () => {
  const { settings, relay } = setup();
  settings.fetchSourcePriority.mockRejectedValue(new Error("network"));
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(relay!.lookup).toHaveBeenCalledWith({
    title: "星",
    platform: "ニンテンドーDS",
    sources: ["rakuten", "yahoo", "igdb"],
  });
});

test("設定画面の保存が終わる前に始めても、並べ替えた順で問い合わせる", async () => {
  const { settings, queryClient, view, Wrapper, relay } = setup();
  await act(() => queryClient.fetchQuery(sourcePriorityQuery(settings, "user-1")));
  const save = deferred();
  settings.saveSourcePriority.mockImplementation(() => save.promise);
  function Saver({ order }: { order: SourceId[] }) {
    const mutation = useSaveSourcePriority();
    useEffect(() => mutation.mutate(order), []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  }
  view.rerender(
    <Wrapper>
      <Saver order={["igdb", "rakuten", "yahoo"]} />
      <Probe />
    </Wrapper>,
  );
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(settings.saveSourcePriority).toHaveBeenCalled();
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(relay!.lookup).toHaveBeenCalledWith({
    title: "星",
    platform: "ニンテンドーDS",
    sources: ["igdb", "rakuten", "yahoo"],
  });
  expect(settings.fetchSourcePriority).toHaveBeenCalledTimes(1);
  await act(async () => save.resolve());
});

test("取り込みの画面から離れて戻っても、続きが見える", async () => {
  const { view, Wrapper, relay } = setup();
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  // ほかの画面へ移る（プロバイダの子が入れ替わる）
  view.rerender(
    <Wrapper>
      <p>一覧</p>
    </Wrapper>,
  );
  await act(() => vi.advanceTimersByTimeAsync(1000));
  view.rerender(
    <Wrapper>
      <Probe />
    </Wrapper>,
  );
  expect(relay!.lookup).toHaveBeenCalledTimes(2);
  expect(screen.getByText("ready:2:")).toBeInTheDocument();
});

test("401 で止まり、理由を出して paused になる", async () => {
  setup({
    relay: fakeRelay(async () => {
      throw new RelayError("unauthorized", "ログインし直してください", 401);
    }),
  });
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText("paused:0:ログインし直してください")).toBeInTheDocument();
});

test("中断して再開すると、結果のない行から続ける", async () => {
  const { relay } = setup();
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  await act(async () => holder.session.pause());
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(relay!.lookup).toHaveBeenCalledTimes(1);
  expect(screen.getByText("paused:1:")).toBeInTheDocument();
  await act(async () => holder.session.lookup());
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(relay!.lookup).toHaveBeenCalledTimes(2);
  expect(relay!.lookup).toHaveBeenLastCalledWith(expect.objectContaining({ title: "月" }));
  expect(screen.getByText("ready:2:")).toBeInTheDocument();
});

test("応答を待つ間に中断してすぐ再開しても、1秒あけ、前の応答は捨てる", async () => {
  let answerFirst: (r: LookupResponse) => void = () => {};
  const relay = fakeRelay(async () => notFound);
  relay.lookup.mockImplementationOnce(
    () => new Promise<LookupResponse>((resolve) => (answerFirst = resolve)),
  );
  setup({ relay });
  await loadAndStart();
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(relay.lookup).toHaveBeenCalledTimes(1);
  await act(async () => holder.session.pause());
  await act(async () => holder.session.lookup());
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(relay.lookup).toHaveBeenCalledTimes(1);
  await act(async () => answerFirst(notFound));
  expect(screen.getByText("lookup:0:")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(relay.lookup).toHaveBeenCalledTimes(2);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(screen.getByText("ready:2:")).toBeInTheDocument();
});

test("中継役がなければ問い合わせず、すぐ確認できる", async () => {
  setup({ relay: null });
  await loadAndStart();
  expect(screen.getByText("ready:0:")).toBeInTheDocument();
});

test("読み込み中にログアウトしたら、読み終えても前の CSV を出さない", async () => {
  const { emit } = setup();
  let finishReading: (bytes: ArrayBuffer) => void = () => {};
  const file = new File([csv], "games.csv");
  file.arrayBuffer = () => new Promise<ArrayBuffer>((resolve) => (finishReading = resolve));
  let reading: Promise<void> = Promise.resolve();
  await act(async () => {
    reading = holder.session.chooseFile(file, platforms);
  });
  await act(async () => emit("SIGNED_OUT", null));
  await act(async () => {
    finishReading(new TextEncoder().encode(csv).buffer as ArrayBuffer);
    await reading;
  });
  expect(holder.session.state).toEqual({ step: "file", error: null });
});

test("途中に空の行がある CSV でも、ファイルでの行番号で確認する", async () => {
  setup({ relay: null });
  const file = new File(["ds/3ds,タイトル\nDS,星\n\nDS,月\n"], "games.csv");
  await act(() => holder.session.chooseFile(file, platforms));
  await act(async () => holder.session.start(platforms));
  const state = holder.session.state;
  expect(state.step === "review" && state.rows.map((r) => r.rowNumber)).toEqual([2, 4]);
});

test("見出しだけの CSV は理由を出す", async () => {
  setup();
  await act(() => holder.session.chooseFile(new File(["タイトル\n"], "a.csv"), platforms));
  expect(holder.session.state).toEqual({
    step: "file",
    error: "データの行がありません。1行目を見出しにした CSV を選んでください",
  });
});

test("登録すると本数ぶん登録し、所持品を読み直して done", async () => {
  const { api, queryClient } = setup({ relay: null });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  await loadAndStart();
  await act(() => holder.session.register(emptyCollection));
  expect(api.registerSoftware).toHaveBeenCalledTimes(3);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["collection"] });
  expect(screen.getByText("done:0:")).toBeInTheDocument();
});
