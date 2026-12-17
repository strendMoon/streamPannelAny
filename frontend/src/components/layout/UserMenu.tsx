import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { useProfileStore } from "../../store/profile";
import { logout } from "../../api/auth";

/** Аватар пользователя (из первого авторизованного сервиса) + аккордеон «Выйти». */
export function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const avatarUrl = useProfileStore((s) => s.avatarUrl);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const onLogout = async () => {
    setOpen(false);
    await logout();
    navigate("/login");
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-panel"
        title="Профиль"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="Аватар"
            className="h-8 w-8 rounded-full border border-border object-cover"
          />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">
            {user?.nickname?.[0]?.toUpperCase() ?? "?"}
          </span>
        )}
        <span className="hidden text-sm font-medium text-text-primary sm:inline">{user?.nickname}</span>
        <span className="text-xs text-text-secondary">▾</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[70] mt-2 w-52 overflow-hidden rounded-lg border border-border bg-surface shadow-xl">
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-sm font-semibold text-text-primary">{user?.nickname}</p>
            <p className="truncate text-xs text-text-secondary">@{user?.login}</p>
          </div>
          <button
            onClick={() => void onLogout()}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-red-500 transition-colors hover:bg-red-500/10"
          >
            <span>⏻</span> Выйти
          </button>
        </div>
      )}
    </div>
  );
}
