import { useEffect } from "react";
import { useUiStore } from "../../store/ui";
import { useProfileStore } from "../../store/profile";
import { Badge } from "../ui";
import { ThemeToggle } from "./ThemeToggle";
import { NotificationBell } from "./NotificationBell";
import { UserMenu } from "./UserMenu";

// TODO: связать с реальным статусом стрима через Socket.io (provider.status)
const IS_LIVE = false;

export function Header() {
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const loadProfile = useProfileStore((s) => s.load);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
      <div className="flex items-center gap-3">
        <button
          onClick={toggleSidebar}
          title="Свернуть/развернуть меню"
          className="flex h-8 w-8 items-center justify-center rounded border border-border bg-panel text-text-secondary transition-colors hover:text-text-primary"
        >
          ☰
        </button>
        <div className="flex items-center gap-2">
          <img src="/favicon.png" alt="StreamPanel" className="h-8 w-8 rounded-lg shadow-sm" />
          <span className="hidden text-base font-semibold text-text-primary sm:inline">StreamPanel</span>
        </div>
        <Badge color={IS_LIVE ? "red" : "gray"}>
          <span className={`h-1.5 w-1.5 rounded-full ${IS_LIVE ? "bg-red-500" : "bg-text-secondary"}`} />
          {IS_LIVE ? "LIVE" : "OFFLINE"}
        </Badge>
      </div>

      <div className="flex items-center gap-3">
        <NotificationBell />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
