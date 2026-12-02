import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createIdleTracker, IDLE_TIMEOUT_MS, setIdleLogout } from "./idle";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
const CHECK_INTERVAL_MS = 60 * 1000;

type Options = { now?: () => number; storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> };

const noStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function defaultStorage() {
  try {
    return window.localStorage;
  } catch {
    return noStorage;
  }
}

// 既定の signOut はサーバー側のセッションも終わらせる。失敗（エラー返却・例外）したら
// この端末だけでも確実にログアウトするため、local スコープでやり直す。
async function signOutEverywhere(client: SupabaseClient) {
  try {
    const { error } = await client.auth.signOut();
    if (!error) return;
  } catch {
    // オフラインなど
  }
  try {
    await client.auth.signOut({ scope: "local" });
  } catch {
    // 最後の手段も失敗したら何もできない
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
        void signOutEverywhere(client).finally(() => setTimeout(() => setIdleLogout(false), 0));
      },
    });

    const onActivity = () => tracker.recordActivity();
    const onVisibility = () => {
      if (document.visibilityState === "visible") tracker.check();
    };
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true });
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
