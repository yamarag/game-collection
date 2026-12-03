import type { BackupStatus } from "../api-types";

const STATUS_KEY = "state/backup-status.json";
const STALE_MS = 26 * 60 * 60 * 1000;

type Stored = Omit<BackupStatus, "needsAttention">;

async function readStored(data: R2Bucket): Promise<Stored> {
  const empty: Stored = { lastSuccessAt: null, lastFailureAt: null, lastError: null };
  const obj = await data.get(STATUS_KEY);
  if (!obj) return empty;
  try {
    return { ...empty, ...((await obj.json()) as Partial<Stored>) };
  } catch {
    return empty;
  }
}

export async function readBackupStatus(data: R2Bucket, now: Date): Promise<BackupStatus> {
  const s = await readStored(data);
  const success = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : null;
  const failure = s.lastFailureAt ? Date.parse(s.lastFailureAt) : null;
  const needsAttention =
    success === null ||
    now.getTime() - success >= STALE_MS ||
    (failure !== null && failure > success);
  return { ...s, needsAttention };
}

export async function recordBackupSuccess(data: R2Bucket, now: Date): Promise<void> {
  const s = await readStored(data);
  await data.put(STATUS_KEY, JSON.stringify({ ...s, lastSuccessAt: now.toISOString() }));
}

export async function recordBackupFailure(
  data: R2Bucket,
  now: Date,
  message: string,
): Promise<void> {
  const s = await readStored(data);
  await data.put(
    STATUS_KEY,
    JSON.stringify({ ...s, lastFailureAt: now.toISOString(), lastError: message.slice(0, 500) }),
  );
}
