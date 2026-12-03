export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;
export const LAST_ACTIVITY_KEY = "gc:lastActivityAt";

// storage への書き込みはこの間隔に1回まで
const WRITE_INTERVAL_MS = 30 * 1000;

type IdleStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface IdleTracker {
  recordActivity(): void; // 最後の操作時刻を保存（保存は30秒に1回まで）
  check(): boolean; // 時間切れなら onTimeout を1回だけ呼んで true
}

function readStored(storage: IdleStorage): number | null {
  try {
    const raw = storage.getItem(LAST_ACTIVITY_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null; // 数字でなければ「無い」扱い
  } catch {
    return null;
  }
}

function write(storage: IdleStorage, at: number) {
  try {
    storage.setItem(LAST_ACTIVITY_KEY, String(at));
  } catch {
    // 保存できなくてもメモリ上の時刻で動く
  }
}

// 自動ログアウトの途中かどうか。signOut が SIGNED_OUT を流すと RequireAuth が外れて
// フックの navigate が当てにならないので、RequireAuth がこの印を見て
// /login?reason=idle へ送る。session が null になった /login?reason=idle で LoginPage が下ろす
// （そのときには RequireAuth はもう印を読み終えている）。次のログイン開始（フックの起動）でも下ろす。
let idleLogoutFlag = false;
export function setIdleLogout(value: boolean) {
  idleLogoutFlag = value;
}
export function isIdleLogout() {
  return idleLogoutFlag;
}

// ログイン直前に呼ぶ。前回の古い値が残っていても、ログイン直後に時間切れにならないようにする。
export function markActivityNow(storage: IdleStorage, now: number = Date.now()) {
  write(storage, now);
}

export function createIdleTracker(opts: {
  timeoutMs: number;
  now: () => number;
  storage: IdleStorage;
  onTimeout: () => void;
}): IdleTracker {
  const { timeoutMs, now, storage, onTimeout } = opts;

  // 保存値が無ければ今を起点にして保存する。あればそれが起点（古ければ最初の check で時間切れ）。
  const initial = readStored(storage);
  const startedAt = initial ?? now();
  if (initial === null) write(storage, startedAt);
  let memoryLast: number = startedAt;
  let lastWrite = -Infinity;
  let timedOut = false;

  // 別のタブでの操作も数えるため、メモリと保存値の新しい方を使う
  function isExpired() {
    const stored = readStored(storage);
    const last = stored === null ? memoryLast : Math.max(memoryLast, stored);
    return now() - last >= timeoutMs;
  }

  return {
    recordActivity() {
      if (timedOut) return;
      // すでに時間切れなら、操作で生き返らせずに時間切れにする（スリープ明けなど）
      if (this.check()) return;
      const t = now();
      memoryLast = t;
      if (t - lastWrite >= WRITE_INTERVAL_MS) {
        lastWrite = t;
        write(storage, t);
      }
    },
    check() {
      if (timedOut) return true;
      if (!isExpired()) return false;
      timedOut = true;
      try {
        storage.removeItem(LAST_ACTIVITY_KEY); // 次のログインに古い値を持ち越さない
      } catch {
        // 無視
      }
      onTimeout();
      return true;
    },
  };
}
