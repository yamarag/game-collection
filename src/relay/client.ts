import type {
  BackupStatus,
  LookupResponse,
  SignResponse,
  SourceId,
} from "../../relay/src/api-types";

export type LookupRequest = ({ jan: string } | { title: string }) & {
  /** 機種マスターの名前。一致する候補を先に並べるだけ */
  platform?: string;
  sources?: SourceId[];
};

// 中継役の失敗。message は利用者に見せる日本語
export class RelayError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "RelayError";
  }
}

export interface RelayApi {
  lookup(req: LookupRequest): Promise<LookupResponse>;
  /** 画像URLを中継役に安全確認させて取り込み、中身を受け取る */
  fetchImage(url: string): Promise<Blob>;
  /** 縮小済みの元画像と小さい画像を保存し、imageKey を返す */
  uploadImage(files: { original: Blob; thumb: Blob }): Promise<string>;
  signImages(imageKeys: string[]): Promise<SignResponse>;
  /** 毎日のバックアップの最後の結果 */
  backupStatus(): Promise<BackupStatus>;
}

export function createRelayApi(opts: {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
  fetch?: typeof fetch;
}): RelayApi {
  const doFetch = opts.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await opts.getAccessToken();
    if (!token) throw new RelayError("unauthorized", "ログインし直してください", 401);
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    let res: Response;
    try {
      res = await doFetch(`${opts.baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new RelayError("network_error", "中継役に接続できませんでした", 0);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      throw new RelayError(
        body?.error?.code ?? "http_error",
        body?.error?.message ?? `中継役でエラーが起きました（${res.status}）`,
        res.status,
      );
    }
    return res;
  }

  const postJson = (path: string, body: unknown) =>
    request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  return {
    async lookup(req) {
      const params = new URLSearchParams();
      if ("jan" in req) params.set("jan", req.jan);
      else params.set("title", req.title);
      if (req.platform) params.set("platform", req.platform);
      if (req.sources) params.set("sources", req.sources.join(","));
      const res = await request(`/lookup?${params}`);
      return (await res.json()) as LookupResponse;
    },
    async fetchImage(url) {
      const res = await postJson("/images/fetch", { url });
      return res.blob();
    },
    async uploadImage({ original, thumb }) {
      const form = new FormData();
      form.append("original", original, "original.jpg");
      form.append("thumb", thumb, "thumb.jpg");
      const res = await request("/images", { method: "POST", body: form });
      return ((await res.json()) as { imageKey: string }).imageKey;
    },
    async signImages(imageKeys) {
      const res = await postJson("/images/sign", { imageKeys });
      return (await res.json()) as SignResponse;
    },
    async backupStatus() {
      const res = await request("/backups/status");
      return (await res.json()) as BackupStatus;
    },
  };
}
