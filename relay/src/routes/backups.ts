import { Hono } from "hono";
import { readBackupStatus } from "../backup/status";
import { requireUser, type AuthEnv } from "../middleware";

export const backupRoutes = new Hono<AuthEnv>();

backupRoutes.get("/backups/status", requireUser, async (c) => {
  const deps = c.get("deps");
  return c.json(await readBackupStatus(deps.data, deps.now()));
});
