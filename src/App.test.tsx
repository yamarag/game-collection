import { act, render, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import App from "./App";
import type { CollectionApi } from "@/collection/api";
import type { Collection } from "@/collection/types";
import type { SettingsApi } from "@/settings/api";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";

const created = vi.hoisted(() => ({ clients: [] as QueryClient[] }));
vi.mock("@/lib/queryClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/queryClient")>();
  return {
    ...actual,
    createQueryClient: () => {
      const client = actual.createQueryClient();
      created.clients.push(client);
      return client;
    },
  };
});

const empty: Collection = { platforms: [], works: [], consoleModels: [], wishlistEditionIds: [] };
function fakeApi(): CollectionApi {
  return { fetchCollection: vi.fn(async () => empty) } as unknown as CollectionApi;
}

test("ログイン済みならコレクションが表示される", async () => {
  render(<App client={createFakeClient(fakeSession()).client} api={fakeApi()} />);
  expect(await screen.findByRole("heading", { name: "コレクション" })).toBeInTheDocument();
});

test("ログアウトすると読み込んだデータのキャッシュを消す", async () => {
  const api = fakeApi();
  const { client, emit } = createFakeClient(fakeSession());
  render(<App client={client} api={api} />);
  const queryClient = created.clients.at(-1)!;
  await screen.findByRole("heading", { name: "コレクション" });
  queryClient.setQueryData(["collection", "user-1"], empty);

  act(() => emit("SIGNED_OUT", null));

  await waitFor(() => expect(queryClient.getQueryData(["collection", "user-1"])).toBeUndefined());
});

test("ログイン中に /settings を開くと設定画面が出る", async () => {
  window.history.pushState({}, "", "/settings");
  try {
    const settingsApi = {
      fetchSourcePriority: vi.fn(async () => ["rakuten", "yahoo", "igdb"]),
    } as unknown as SettingsApi;
    render(
      <App
        client={createFakeClient(fakeSession()).client}
        api={fakeApi()}
        settingsApi={settingsApi}
      />,
    );
    expect(await screen.findByRole("heading", { name: "設定" })).toBeInTheDocument();
    expect(await screen.findByRole("list", { name: "情報の取得元の順番" })).toBeInTheDocument();
  } finally {
    window.history.pushState({}, "", "/");
  }
});
