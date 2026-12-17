import { useEffect, useRef, useState, type ReactNode } from "react";

export function DockPanel({
  title,
  icon,
  onHide,
  onEmbed,
  headerExtra,
  children,
}: {
  title: string;
  icon?: ReactNode;
  onHide?: () => void;
  onEmbed?: () => void;
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="relative flex h-full flex-col overflow-visible rounded-lg border border-border bg-surface">
      <div className="dock-handle flex shrink-0 cursor-move items-center justify-between rounded-t-lg border-b border-border bg-panel px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-text-primary">
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1">
          {headerExtra}
          <div ref={menuRef} className="relative no-drag">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="no-drag rounded px-1.5 text-base leading-none text-text-secondary transition-colors hover:text-text-primary"
              title="Действия с виджетом"
              aria-label="Действия с виджетом"
              aria-expanded={menuOpen}
            >
              ⋮
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded border border-border bg-surface p-1 shadow-xl">
                {onHide && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onHide();
                    }}
                    className="block w-full rounded px-2 py-1.5 text-left text-xs text-text-primary transition-colors hover:bg-panel"
                  >
                    Скрыть
                  </button>
                )}
                {onEmbed && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEmbed();
                    }}
                    className="block w-full rounded px-2 py-1.5 text-left text-xs text-text-primary transition-colors hover:bg-panel"
                  >
                    Встроить в OBS
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-b-lg">{children}</div>
    </div>
  );
}
