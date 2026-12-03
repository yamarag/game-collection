import { createIdleTracker, IDLE_TIMEOUT_MS, LAST_ACTIVITY_KEY } from "./idle";

const MIN = 60 * 1000;

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
  };
}

function setup(storage = memoryStorage(), start = 1_000_000) {
  const clock = { t: start };
  const onTimeout = vi.fn();
  const make = () =>
    createIdleTracker({ timeoutMs: IDLE_TIMEOUT_MS, now: () => clock.t, storage, onTimeout });
  return { clock, onTimeout, storage, tracker: make(), make };
}

test("1時間は 3,600,000 ミリ秒", () => {
  expect(IDLE_TIMEOUT_MS).toBe(3_600_000);
});

test("59分59秒では時間切れにならない", () => {
  const { clock, tracker, onTimeout } = setup();
  clock.t += 59 * MIN + 59_000;
  expect(tracker.check()).toBe(false);
  expect(onTimeout).not.toHaveBeenCalled();
});

test("ちょうど60分で時間切れになる", () => {
  const { clock, tracker } = setup();
  clock.t += 60 * MIN;
  expect(tracker.check()).toBe(true);
});

test("60分たつと onTimeout が1回だけ呼ばれる", () => {
  const { clock, tracker, onTimeout } = setup();
  clock.t += 61 * MIN;
  expect(tracker.check()).toBe(true);
  expect(tracker.check()).toBe(true);
  expect(onTimeout).toHaveBeenCalledTimes(1);
});

test("操作があると時間がリセットされる", () => {
  const { clock, tracker } = setup();
  clock.t += 30 * MIN;
  tracker.recordActivity();
  clock.t += 59 * MIN;
  expect(tracker.check()).toBe(false);
});

test("起動時、保存された最後の操作が60分以上前なら即時間切れ", () => {
  const storage = memoryStorage({ [LAST_ACTIVITY_KEY]: String(1_000_000 - 61 * MIN) });
  const { tracker, onTimeout } = setup(storage);
  expect(tracker.check()).toBe(true);
  expect(onTimeout).toHaveBeenCalledTimes(1);
});

test("別のタブでの操作（同じstorage）も操作として扱う", () => {
  const storage = memoryStorage();
  const a = setup(storage);
  const b = setup(storage);
  a.clock.t += 50 * MIN;
  b.clock.t = a.clock.t;
  a.tracker.recordActivity();
  b.clock.t += 20 * MIN; // B 単独なら 70 分
  a.clock.t = b.clock.t;
  expect(b.tracker.check()).toBe(false);
});

test("保存値がないときは起動時刻を保存する", () => {
  const { storage } = setup();
  expect(storage.data.get(LAST_ACTIVITY_KEY)).toBe("1000000");
});

test("保存は30秒に1回まで（最初の1回はすぐ書く）", () => {
  const { clock, tracker, storage } = setup();
  storage.setItem.mockClear();
  tracker.recordActivity();
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  clock.t += 29_000;
  tracker.recordActivity();
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  clock.t += 1_000;
  tracker.recordActivity();
  expect(storage.setItem).toHaveBeenCalledTimes(2);
  expect(storage.data.get(LAST_ACTIVITY_KEY)).toBe(String(clock.t));
});

test("保存を省いた間の操作もメモリには残り、時間切れの判定に使われる", () => {
  const { clock, tracker } = setup();
  tracker.recordActivity();
  clock.t += 59 * MIN;
  tracker.recordActivity(); // 保存は省かれてもよい
  clock.t += 59 * MIN;
  expect(tracker.check()).toBe(false);
});

test("時間切れで保存値を消す", () => {
  const { clock, tracker, storage } = setup();
  clock.t += 61 * MIN;
  tracker.check();
  expect(storage.data.has(LAST_ACTIVITY_KEY)).toBe(false);
});

test("数字でない保存値は無いものとして扱う", () => {
  const storage = memoryStorage({ [LAST_ACTIVITY_KEY]: "abc" });
  const { tracker } = setup(storage);
  expect(tracker.check()).toBe(false);
  expect(storage.data.get(LAST_ACTIVITY_KEY)).toBe("1000000");
});

test("storage が例外を投げても動く", () => {
  const boom = () => {
    throw new Error("denied");
  };
  const storage = { getItem: boom, setItem: boom, removeItem: boom };
  const clock = { t: 0 };
  const onTimeout = vi.fn();
  const tracker = createIdleTracker({
    timeoutMs: IDLE_TIMEOUT_MS,
    now: () => clock.t,
    storage,
    onTimeout,
  });
  tracker.recordActivity();
  clock.t += 59 * MIN;
  expect(tracker.check()).toBe(false);
  clock.t += 2 * MIN;
  expect(tracker.check()).toBe(true);
  expect(onTimeout).toHaveBeenCalledTimes(1);
});

test("60分以上たった後の操作は時間を戻さず、時間切れにする", () => {
  const { clock, tracker, onTimeout, storage } = setup();
  clock.t += 61 * MIN;
  tracker.recordActivity();
  expect(onTimeout).toHaveBeenCalledTimes(1);
  expect(storage.data.has(LAST_ACTIVITY_KEY)).toBe(false);
  expect(tracker.check()).toBe(true);
});
