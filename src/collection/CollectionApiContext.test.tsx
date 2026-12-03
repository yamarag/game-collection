import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/auth/AuthProvider";
import { createQueryClient } from "@/lib/queryClient";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import type { CollectionApi } from "./api";
import {
  CollectionApiProvider,
  useCollection,
  useCollectionMutation,
} from "./CollectionApiContext";

function Probe() {
  const { data, fetchStatus } = useCollection();
  return <p>{data ? "loaded" : fetchStatus}</p>;
}

function renderProbe(session: ReturnType<typeof fakeSession> | null) {
  const api = {
    fetchCollection: vi.fn(async () => ({
      platforms: [],
      works: [],
      consoleModels: [],
      wishlistEditionIds: [],
    })),
  } as unknown as CollectionApi;
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AuthProvider client={createFakeClient(session).client}>
        <CollectionApiProvider api={api}>
          <Probe />
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return api;
}

test("ログインしていれば読み込む", async () => {
  const api = renderProbe(fakeSession());
  expect(await screen.findByText("loaded")).toBeInTheDocument();
  expect(api.fetchCollection).toHaveBeenCalledTimes(1);
});

test("ログインしていなければ読み込まない", async () => {
  const api = renderProbe(null);
  await waitFor(() => expect(screen.getByText("idle")).toBeInTheDocument());
  expect(api.fetchCollection).not.toHaveBeenCalled();
});

test("更新が失敗しても、読み込んだデータを取り直す", async () => {
  const user = userEvent.setup();
  const queryClient = createQueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const api = {
    updateWorkTitle: vi.fn(async () => {
      throw new Error("だめ");
    }),
  } as unknown as CollectionApi;
  function Button() {
    const m = useCollectionMutation((a, t: string) => a.updateWorkTitle("w1", t));
    return <button onClick={() => m.mutate("x")}>実行</button>;
  }
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <CollectionApiProvider api={api}>
          <Button />
        </CollectionApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "実行" }));
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["collection"] }));
});
