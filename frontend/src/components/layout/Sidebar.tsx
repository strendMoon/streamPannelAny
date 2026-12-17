import { useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { useUiStore } from "../../store/ui";

interface LeafItem {
  to: string;
  label: string;
  icon: string;
}

const SETTINGS_ID = "settings";

function navClass(isActive: boolean) {
  return `flex items-center gap-3 rounded px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? "bg-accent/15 text-accent" : "text-text-secondary hover:bg-panel hover:text-text-primary"
  }`;
}

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const setCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const openGroups = useUiStore((s) => s.openGroups);
  const toggleGroup = useUiStore((s) => s.toggleGroup);
  const openGroup = useUiStore((s) => s.openGroup);
  const location = useLocation();
  const user = useAuthStore((s) => s.user);

  const settingsChildren: LeafItem[] = [
    { to: "/settings/profile", label: "Профиль", icon: "👤" },
    { to: "/settings/live", label: "Прямая трансляция", icon: "📡" },
    { to: "/settings/widgets", label: "Виджеты", icon: "🎛️" },
    { to: "/settings/chats", label: "Чаты", icon: "💬" },
    ...(user?.role === "superadmin" ? [{ to: "/settings/admin", label: "Админ", icon: "🛡️" }] : []),
  ];

  const settingsOpen = !!openGroups[SETTINGS_ID];
  const settingsActive = location.pathname.startsWith("/settings");

  // При переходе в подпункт «Настроек» — автоматически раскрываем группу.
  useEffect(() => {
    if (settingsActive) openGroup(SETTINGS_ID);
  }, [settingsActive, openGroup]);

  const leafItems: LeafItem[] = [
    { to: "/workshop", label: "Мастерская", icon: "🧩" },
    { to: "/donation", label: "Донат", icon: "💜" },
  ];

  const handleSettingsClick = () => {
    if (collapsed) {
      // Свёрнутое меню: у кнопки есть подпункты — разворачиваем меню.
      setCollapsed(false);
      openGroup(SETTINGS_ID);
    } else {
      toggleGroup(SETTINGS_ID);
    }
  };

  const renderIcon = (icon: string) => <span className="w-5 shrink-0 text-center">{icon}</span>;

  return (
    <aside
      className={`${collapsed ? "w-14" : "w-56"} flex shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200`}
    >
      <nav className="flex-1 space-y-1 overflow-y-auto p-2">
        {leafItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) => `${navClass(isActive)} ${collapsed ? "justify-center px-0" : ""}`}
          >
            {renderIcon(item.icon)}
            {!collapsed && item.label}
          </NavLink>
        ))}

        {/* Группа «Настройки» с подпунктами */}
        <div>
          <button
            onClick={handleSettingsClick}
            title={collapsed ? "Настройки" : undefined}
            className={`w-full ${navClass(settingsActive)} ${collapsed ? "justify-center px-0" : ""}`}
          >
            {renderIcon("⚙️")}
            {!collapsed && <span className="flex-1 text-left">Настройки</span>}
            {!collapsed && (
              <span className={`text-xs transition-transform ${settingsOpen ? "rotate-90" : ""}`}>▸</span>
            )}
          </button>

          {!collapsed && settingsOpen && (
            <div className="mt-1 ml-4 space-y-1 border-l border-border pl-2">
              {settingsChildren.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `${navClass(isActive)} py-1.5 text-[13px]`}
                >
                  {renderIcon(item.icon)}
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}
        </div>
      </nav>
    </aside>
  );
}
