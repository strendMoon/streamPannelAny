import { useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuthStore } from "./store/auth";
import { initAuth } from "./api/auth";
import { unlockAudio } from "./lib/sound";
import { CookieConsent } from "./components/CookieConsent";
import { ToastHost } from "./components/ToastHost";
import { AppLayout } from "./components/layout/AppLayout";
import { Spinner } from "./components/ui";
import { LoginPage } from "./pages/LoginPage";
import { OAuthErrorPage } from "./pages/OAuthErrorPage";
import { PrivacyPage, TermsPage } from "./pages/LegalPages";
import { WorkshopPage } from "./pages/WorkshopPage";
import { DonationPage } from "./pages/MiscPages";
import { SettingsPage } from "./pages/SettingsPage";
import { ChatWidget } from "./pages/widgets/ChatWidget";
import { AlertsWidget } from "./pages/widgets/AlertsWidget";
import { EmbedWidgetPage } from "./pages/widgets/EmbedWidgetPage";

function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-base">
      <Spinner />
    </div>
  );
}

function ProtectedRoute() {
  const user = useAuthStore((s) => s.user);
  const initialized = useAuthStore((s) => s.initialized);
  const location = useLocation();

  if (!initialized) return <FullScreenSpinner />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}

export default function App() {
  const location = useLocation();
  const isWidgetRoute = location.pathname.startsWith("/widget/");

  useEffect(() => {
    void initAuth();
  }, []);

  // Активация аудио-контекста по первому клику пользователя
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/oauth/error" element={<OAuthErrorPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        {/* Публичные OBS-виджеты */}
        <Route path="/widget/chat/:obsToken" element={<ChatWidget />} />
        <Route path="/widget/alerts/:obsToken" element={<AlertsWidget />} />
        <Route path="/widget/:widgetId/:obsToken" element={<EmbedWidgetPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/workshop" element={<WorkshopPage />} />
            <Route path="/donation" element={<DonationPage />} />
            <Route path="/settings" element={<Navigate to="/settings/profile" replace />} />
            <Route path="/settings/:tab" element={<SettingsPage />} />
          </Route>
        </Route>

        {/* Профиль и статистика теперь внутри «Настройки → Профиль» */}
        <Route path="/profile" element={<Navigate to="/settings/profile" replace />} />
        <Route path="/stats" element={<Navigate to="/settings/profile" replace />} />
        <Route path="/" element={<Navigate to="/workshop" replace />} />
        <Route path="*" element={<Navigate to="/workshop" replace />} />
      </Routes>
      {!isWidgetRoute && <CookieConsent />}
      {!isWidgetRoute && <ToastHost />}
    </>
  );
}
