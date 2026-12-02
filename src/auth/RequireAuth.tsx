import { Navigate, Outlet } from "react-router";
import { useAuth } from "./AuthProvider";
import { isIdleLogout } from "./idle";
import { useIdleLogout } from "./useIdleLogout";

// フックは条件付きで呼べないので、ログイン中だけ描かれる小さな部品に入れる。
function IdleWatcher() {
  const { client } = useAuth();
  useIdleLogout(client);
  return null;
}

// ルートの親要素として使う。子ルートは <Outlet /> に描かれる。
export function RequireAuth() {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (!session) return <Navigate to={isIdleLogout() ? "/login?reason=idle" : "/login"} replace />;
  return (
    <>
      <IdleWatcher />
      <Outlet />
    </>
  );
}
