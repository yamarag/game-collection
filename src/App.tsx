import type { SupabaseClient } from "@supabase/supabase-js";
import { BrowserRouter, Route, Routes } from "react-router";
import { AuthProvider } from "@/auth/AuthProvider";
import { RequireAuth } from "@/auth/RequireAuth";
import HomePage from "@/routes/HomePage";
import LoginPage from "@/routes/LoginPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<HomePage />} />
      </Route>
    </Routes>
  );
}

export default function App({ client }: { client: SupabaseClient }) {
  return (
    <AuthProvider client={client}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
