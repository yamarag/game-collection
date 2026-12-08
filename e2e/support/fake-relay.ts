// E2E で中継役の代わりに立てるサーバー。取得元や本物の中継役には通信しない。
// API の形は relay/src/api-types.ts に合わせる（画面が使うものだけ）
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type {
  ApiError,
  BackupStatus,
  Candidate,
  LookupResponse,
  SignResponse,
} from "../../relay/src/api-types";
import { E2E_CANDIDATE } from "./catalog";

export type FakeRelay = { url: string; close(): Promise<void> };

function send(req: IncomingMessage, res: ServerResponse, status: number, body?: unknown) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "origin");
  }
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

const apiError = (code: string, message: string): ApiError => ({ error: { code, message } });

export function startFakeRelay(opts: {
  port: number;
  candidates?: Candidate[];
}): Promise<FakeRelay> {
  const candidates = opts.candidates ?? [E2E_CANDIDATE];

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (req.method === "OPTIONS") {
      res.setHeader("access-control-allow-headers", "authorization, content-type");
      res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
      res.setHeader("access-control-max-age", "600");
      send(req, res, 204);
      return;
    }
    // 読み残しがあると接続が閉じないことがあるので、本文は読み捨てる
    req.resume();
    if (url.pathname === "/health") return send(req, res, 200, { ok: true });
    if (!/^Bearer \S+/.test(req.headers.authorization ?? "")) {
      return send(req, res, 401, apiError("unauthorized", "ログインし直してください"));
    }
    if (req.method === "GET" && url.pathname === "/lookup") {
      const jan = url.searchParams.get("jan");
      const found = jan ? candidates.filter((c) => c.jan === jan) : [];
      const body: LookupResponse = {
        candidates: found,
        attempts: [{ source: "rakuten", status: found.length > 0 ? "found" : "empty" }],
      };
      return send(req, res, 200, body);
    }
    if (req.method === "POST" && url.pathname === "/images/sign") {
      const body: SignResponse = {
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        urls: {},
      };
      return send(req, res, 200, body);
    }
    if (req.method === "GET" && url.pathname === "/backups/status") {
      const body: BackupStatus = {
        lastSuccessAt: new Date().toISOString(),
        lastFailureAt: null,
        lastError: null,
        needsAttention: false,
      };
      return send(req, res, 200, body);
    }
    send(req, res, 404, apiError("not_found", "見つかりません"));
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}
