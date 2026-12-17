import { useState } from "react";
import { AdminUsers } from "./AdminUsers";
import { AdminErrors } from "./AdminErrors";
import { AdminAudit } from "./AdminAudit";
import { AdminNotifications } from "./AdminNotifications";

const TABS = [
  { id: "users", label: "Пользователи и статистика" },
  { id: "errors", label: "Системные логи и ошибки" },
  { id: "audit", label: "Журнал аудита" },
  { id: "notifications", label: "Оповещения" },
] as const;

export function AdminPage() {
  const [tab, setTab] = useState<string>("users");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "bg-accent text-white"
                : "border border-border bg-surface text-text-secondary hover:text-text-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "users" && <AdminUsers />}
      {tab === "errors" && <AdminErrors />}
      {tab === "audit" && <AdminAudit />}
      {tab === "notifications" && <AdminNotifications />}
    </div>
  );
}
