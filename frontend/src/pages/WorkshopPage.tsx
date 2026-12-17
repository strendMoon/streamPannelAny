import { useEffect } from "react";
import { useStreamSocket } from "../hooks/useStreamSocket";
import { useWorkshopStore } from "../store/workshop";
import { useProfileStore } from "../store/profile";
import { Badge, Spinner } from "../components/ui";
import { WorkshopGrid } from "../components/workshop/WorkshopGrid";

export function WorkshopPage() {
  const connected = useStreamSocket();
  const layout = useWorkshopStore((s) => s.layout);
  const load = useWorkshopStore((s) => s.load);
  const reset = useWorkshopStore((s) => s.reset);
  const loadProfile = useProfileStore((s) => s.load);

  useEffect(() => {
    void load();
    void loadProfile();
  }, [load, loadProfile]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Мастерская</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Чаты, донаты, статусы и предпросмотр трансляции — перетаскивайте и меняйте размеры виджетов
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={connected ? "green" : "red"}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${connected ? "bg-green-500" : "bg-red-500"}`} />
            {connected ? "Подключено" : "Нет соединения"}
          </Badge>
          <button
            onClick={() => void reset()}
            title="Сбросить сетку"
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-panel px-3 text-xs font-medium text-text-secondary transition-colors hover:border-accent/40 hover:text-text-primary"
          >
            🔄 <span className="hidden sm:inline">Сбросить сетку</span>
          </button>
        </div>
      </div>

      {layout ? (
        <WorkshopGrid />
      ) : (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      )}
    </div>
  );
}
