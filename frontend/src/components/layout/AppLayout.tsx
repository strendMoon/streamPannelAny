import { Outlet } from "react-router-dom";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { Footer } from "./Footer";
import { ForcePasswordBanner } from "./ForcePasswordBanner";

export function AppLayout() {
  return (
    <div className="flex h-full flex-col">
      <Header />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto bg-base">
          {/* Полная ширина — для адаптивной сетки «Мастерской» на мониторах вплоть до 4K */}
          <div className="w-full space-y-4 p-4 sm:p-6">
            <ForcePasswordBanner />
            <Outlet />
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
