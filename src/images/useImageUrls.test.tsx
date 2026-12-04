import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/auth/AuthProvider";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { createFakeClient, fakeSession } from "@/test/fakeSupabase";
import { fakeSigningRelay } from "@/test/fakeRelay";
import { useImageUrls } from "./useImageUrls";

const fakeRelay = fakeSigningRelay;

function wrapper(relay: RelayApi | null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={createFakeClient(fakeSession()).client}>
        <RelayApiProvider api={relay}>{children}</RelayApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

test("空と重複を除いて並べ替え、200件ずつ頼む", async () => {
  const relay = fakeRelay();
  const keys = Array.from({ length: 250 }, (_, i) => `k${String(249 - i).padStart(3, "0")}`);
  const { result } = renderHook(() => useImageUrls([...keys, null, undefined, "k000"]), {
    wrapper: wrapper(relay),
  });
  await waitFor(() => expect(result.current.size).toBe(250));
  expect(relay.signImages).toHaveBeenCalledTimes(2);
  const [first] = relay.signImages.mock.calls[0]!;
  const [second] = relay.signImages.mock.calls[1]!;
  expect(first).toHaveLength(200);
  expect(first[0]).toBe("k000");
  expect(second).toHaveLength(50);
  expect(result.current.get("k010")).toEqual({
    original: "https://r2.test/k010",
    thumb: "https://r2.test/t/k010",
  });
});

test("中継役がなければ頼まずに空", async () => {
  const { result } = renderHook(() => useImageUrls(["k1"]), { wrapper: wrapper(null) });
  expect(result.current.size).toBe(0);
});

test("キーがなければ頼まない", async () => {
  const relay = fakeRelay();
  const { result } = renderHook(() => useImageUrls([null]), { wrapper: wrapper(relay) });
  expect(result.current.size).toBe(0);
  expect(relay.signImages).not.toHaveBeenCalled();
});

test("頼むのに失敗したら空", async () => {
  const relay = fakeRelay();
  relay.signImages.mockRejectedValue(new Error("network"));
  const { result } = renderHook(() => useImageUrls(["k1"]), { wrapper: wrapper(relay) });
  await waitFor(() => expect(relay.signImages).toHaveBeenCalled());
  expect(result.current.size).toBe(0);
});
