import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { readPublicEnv } from "./lib/env";
import { createSupabaseClient } from "./lib/supabase";
import { followSystemTheme } from "./lib/theme";
import { createRelayApi } from "./relay/client";
import "./styles.css";

function bootstrap() {
  try {
    const client = createSupabaseClient();
    const { relayUrl } = readPublicEnv(import.meta.env);
    // 中継役には、Supabase のアクセストークンを付けて呼ぶ
    const relay = relayUrl
      ? createRelayApi({
          baseUrl: relayUrl,
          getAccessToken: async () =>
            (await client.auth.getSession()).data.session?.access_token ?? null,
        })
      : null;
    return <App client={client} relay={relay} />;
  } catch (error) {
    return <p className="p-6">{error instanceof Error ? error.message : String(error)}</p>;
  }
}

followSystemTheme();

createRoot(document.getElementById("root")!).render(<StrictMode>{bootstrap()}</StrictMode>);
