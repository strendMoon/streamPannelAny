import { useState } from "react";
import { Link } from "react-router-dom";
import { logConsent } from "../api/consent";
import { Button } from "./ui";

const STORAGE_KEY = "cookie_consent";

/** Cookie-баннер (152-ФЗ): показывается при первом визите. */
export function CookieConsent() {
  const [visible, setVisible] = useState(() => localStorage.getItem(STORAGE_KEY) !== "accepted");

  if (!visible) return null;

  const accept = () => {
    localStorage.setItem(STORAGE_KEY, "accepted");
    setVisible(false);
    void logConsent("COOKIES");
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-surface p-4 shadow-[0_-4px_20px_rgba(0,0,0,0.2)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-text-secondary">
          Мы используем технически необходимые cookie для работы сессий (JWT-авторизация).{" "}
          <Link to="/privacy" className="text-accent hover:underline">
            Политика использования cookie
          </Link>
        </p>
        <Button onClick={accept}>Согласен</Button>
      </div>
    </div>
  );
}
