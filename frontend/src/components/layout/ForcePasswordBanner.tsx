import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { Button } from "../ui";

/** Баннер с предложением сменить стандартный пароль (forcePasswordChange). */
export function ForcePasswordBanner() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  if (!user?.forcePasswordChange) return null;

  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3">
      <p className="text-sm text-text-primary">
        Вы вошли с временным паролем. Для безопасности рекомендуем сменить его прямо сейчас.
      </p>
      <Button variant="secondary" onClick={() => navigate("/profile")}>
        Сменить пароль
      </Button>
    </div>
  );
}
