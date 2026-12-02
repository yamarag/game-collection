import { Navigate, Outlet } from "react-router";
import { useAuth } from "./AuthProvider";

// ルートの親要素として使う。子ルートは <Outlet /> に描かれる。
export function RequireAuth() {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}
