import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { createSupabaseClient } from "./lib/supabase";
import { followSystemTheme } from "./lib/theme";
import "./styles.css";

function bootstrap() {
  try {
    return <App client={createSupabaseClient()} />;
  } catch (error) {
    return <p className="p-6">{error instanceof Error ? error.message : String(error)}</p>;
  }
}

followSystemTheme();

createRoot(document.getElementById("root")!).render(<StrictMode>{bootstrap()}</StrictMode>);
