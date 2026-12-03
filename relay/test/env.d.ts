import type { RelayEnv } from "../src/env";

declare global {
  namespace Cloudflare {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- cloudflare:test の env に型を付ける
    interface Env extends RelayEnv {}
  }
}
