import { useEffect, useMemo, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Route, Routes } from "react-router";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import { RequireAuth } from "@/auth/RequireAuth";
import { createCollectionApi, type CollectionApi } from "@/collection/api";
import { CollectionApiProvider } from "@/collection/CollectionApiContext";
import { Toaster } from "@/components/ui/sonner";
import { ImportSessionProvider } from "@/import/ImportSessionContext";
import { createQueryClient } from "@/lib/queryClient";
import { AppRouter } from "@/lib/router";
import type { RelayApi } from "@/relay/client";
import { RelayApiProvider } from "@/relay/RelayApiContext";
import { AppShell } from "@/routes/AppShell";
import ConsolePage from "@/routes/ConsolePage";
import ImportPage from "@/routes/ImportPage";
import ListPage from "@/routes/ListPage";
import LoginPage from "@/routes/LoginPage";
import RegisterPage from "@/routes/RegisterPage";
import SearchPage from "@/routes/SearchPage";
import SettingsPage from "@/routes/SettingsPage";
import WishlistPage from "@/routes/WishlistPage";
import WorkPage from "@/routes/WorkPage";
import { createSettingsApi, type SettingsApi } from "@/settings/api";
import { SettingsApiProvider } from "@/settings/SettingsApiContext";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route
          path="/"
          element={
            <AppShell>
              <ListPage />
            </AppShell>
          }
        />
        <Route
          path="/works/:workId"
          element={
            <AppShell>
              <WorkPage />
            </AppShell>
          }
        />
        <Route
          path="/search"
          element={
            <AppShell>
              <SearchPage />
            </AppShell>
          }
        />
        <Route
          path="/wishlist"
          element={
            <AppShell>
              <WishlistPage />
            </AppShell>
          }
        />
        <Route
          path="/wishlist/new"
          element={
            <AppShell>
              <RegisterPage purpose="wish" />
            </AppShell>
          }
        />
        <Route
          path="/register"
          element={
            <AppShell>
              <RegisterPage />
            </AppShell>
          }
        />
        <Route
          path="/consoles/:modelId"
          element={
            <AppShell>
              <ConsolePage />
            </AppShell>
          }
        />
        <Route
          path="/import"
          element={
            <AppShell>
              <ImportPage />
            </AppShell>
          }
        />
        <Route
          path="/settings"
          element={
            <AppShell>
              <SettingsPage />
            </AppShell>
          }
        />
      </Route>
    </Routes>
  );
}

// ログアウトしたら、読み込んだデータを画面のメモリから消す
function ClearCacheOnLogout({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!loading && !session) queryClient.clear();
  }, [session, loading, queryClient]);
  return children;
}

export default function App({
  client,
  api,
  relay,
  settingsApi,
}: {
  client: SupabaseClient;
  api?: CollectionApi;
  /** 中継役。URL が設定されていなければ null（main.tsx で作る） */
  relay?: RelayApi | null;
  settingsApi?: SettingsApi;
}) {
  const queryClient = useMemo(() => createQueryClient(), []);
  const collectionApi = useMemo(() => api ?? createCollectionApi(client), [api, client]);
  const settings = useMemo(() => settingsApi ?? createSettingsApi(client), [settingsApi, client]);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={client}>
        <ClearCacheOnLogout>
          <CollectionApiProvider api={collectionApi}>
            <RelayApiProvider api={relay ?? null}>
              <SettingsApiProvider api={settings}>
                <ImportSessionProvider>
                  <AppRouter>
                    <AppRoutes />
                  </AppRouter>
                </ImportSessionProvider>
              </SettingsApiProvider>
            </RelayApiProvider>
          </CollectionApiProvider>
        </ClearCacheOnLogout>
      </AuthProvider>
      {/* iPhone の幅では、下のタブに重ならないよう上げる。高さは styles.css の --toast-mobile-bottom */}
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: "calc(var(--toast-mobile-bottom) + env(safe-area-inset-bottom))" }}
      />
    </QueryClientProvider>
  );
}
