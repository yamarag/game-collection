import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createIdleTracker, IDLE_TIMEOUT_MS, setIdleLogout } from "./idle";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
const CHECK_INTERVAL_MS = 60 * 1000;

type Options = {
  now?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
};

const noStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function defaultStorage() {
  try {
    return window.localStorage;
  } catch {
    return noStorage;
  }
}

// 自動ログアウトはこの端末のセッションだけを終わらせる（scope: "local"）。既定の global だと
// 同じ利用者の全端末のリフレッシュトークンが失効し、買い物中のiPhoneまで巻き込むため。
// local は、サーバー側のこのセッションを失効させつつ、手元の保存（共有ストレージ）は通信の前に消す。
// 通信に失敗しても（エラー返却・例外）手元はログアウト済みなので、握りつぶしてよい。
async function signOutThisDevice(client: SupabaseClient) {
  try {
    await client.auth.signOut({ scope: "local" });
  } catch {
    // オフラインなど
  }
}

export function useIdleLogout(client: SupabaseClient, options?: Options): void {
  const navigate = useNavigate();
  const optionsRef = useRef(options);

  useEffect(() => {
    setIdleLogout(false);
    const now = optionsRef.current?.now ?? (() => Date.now());
    const storage = optionsRef.current?.storage ?? defaultStorage();
    const tracker = createIdleTracker({
      timeoutMs: IDLE_TIMEOUT_MS,
      now,
      storage,
      onTimeout: () => {
        setIdleLogout(true);
        // 先に画面を移す。signOut が SIGNED_OUT を流すと RequireAuth が外れてこのフックも
        // アンマウントされ、その後の navigate は当てにならないため。
        navigate("/login?reason=idle", { replace: true });
        // 終わったら印を下ろす（RequireAuth が SIGNED_OUT を処理し終えた後になるよう1周待つ）
        void signOutThisDevice(client).finally(() => setTimeout(() => setIdleLogout(false), 0));
      },
    });

    const onActivity = () => tracker.recordActivity();
    const onVisibility = () => {
      if (document.visibilityState === "visible") tracker.check();
    };
    for (const type of ACTIVITY_EVENTS)
      window.addEventListener(type, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(() => tracker.check(), CHECK_INTERVAL_MS);
    tracker.check();

    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [client, navigate]);
}
