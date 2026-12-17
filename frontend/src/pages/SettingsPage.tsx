import { Navigate, useParams } from "react-router-dom";
import { useAuthStore } from "../store/auth";
import { AdminPage } from "./admin/AdminPage";
import { ProfilePage } from "./ProfilePage";
import { WidgetsSettings } from "../components/settings/WidgetsSettings";
import { ChatsSettings } from "../components/settings/ChatsSettings";
import { LiveSettings } from "../components/settings/LiveSettings";

export function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const { tab } = useParams<{ tab: string }>();

  const normalized = tab ?? "profile";
  const isAdmin = user?.role === "superadmin";

  // Без подпункта — перенаправляем на «Профиль».
  if (!tab) return <Navigate to="/settings/profile" replace />;

  // «Админ» доступен только суперпользователю.
  if (normalized === "admin" && !isAdmin) return <Navigate to="/settings/profile" replace />;

  // Старая вкладка «Окна» перенесена в «Виджеты».
  if (normalized === "windows") return <Navigate to="/settings/widgets" replace />;

  return (
    <div className="space-y-6">
      {normalized === "profile" ? (
        <ProfilePage />
      ) : normalized === "admin" ? (
        <AdminPage />
      ) : normalized === "live" ? (
        <LiveSettings />
      ) : normalized === "widgets" ? (
        <WidgetsSettings />
      ) : normalized === "chats" ? (
        <ChatsSettings />
      ) : (
        <Navigate to="/settings/profile" replace />
      )}
    </div>
  );
}
