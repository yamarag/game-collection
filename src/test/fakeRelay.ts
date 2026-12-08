import type { BackupStatus, SignResponse } from "../../relay/src/api-types";
import type { RelayApi } from "@/relay/client";

/** 署名URLを `https://r2.test/<key>`（小さい画像は `https://r2.test/t/<key>`）で返す偽の中継役 */
export function fakeSigningRelay() {
  return {
    lookup: vi.fn(),
    fetchImage: vi.fn(),
    uploadImage: vi.fn(),
    backupStatus: vi.fn<() => Promise<BackupStatus>>(),
    signImages: vi.fn(async (keys: string[]): Promise<SignResponse> => ({
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      urls: Object.fromEntries(
        keys.map((k) => [k, { original: `https://r2.test/${k}`, thumb: `https://r2.test/t/${k}` }]),
      ),
    })),
  } satisfies RelayApi;
}
