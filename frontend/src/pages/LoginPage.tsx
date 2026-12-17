import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { login, register } from "../api/auth";
import { useAuthStore } from "../store/auth";
import { extractError } from "../lib/api";
import { notifySuccess } from "../lib/notifications";
import { Button, Input, Label } from "../components/ui";

const PROVIDERS = [
  { id: "vk", label: "VK Live", short: "VK", color: "#0077FF" },
  { id: "youtube", label: "YouTube", short: "YT", color: "#FF0000" },
  { id: "twitch", label: "Twitch", short: "TW", color: "#9146FF" },
  { id: "kick", label: "Kick", short: "KK", color: "#53FC18" },
  { id: "donationalerts", label: "DonationAlerts", short: "DA", color: "#F59E0B" },
];

const FEATURES = [
  { icon: "💬", title: "Единый чат и донаты", text: "Twitch, YouTube, Kick, VK Live и DonationAlerts в одном окне" },
  { icon: "📡", title: "Локальный рестрим", text: "Один поток из OBS — сразу на несколько платформ без перекодирования" },
  { icon: "🎥", title: "OBS-виджеты", text: "Чат, алерты и предпросмотр трансляции прямо в OBS Studio" },
];

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const banned = params.get("banned") === "1";
  const until = params.get("until");
  const reason = params.get("reason");

  const [mode, setMode] = useState<"login" | "register">("login");
  const [consent, setConsent] = useState(false);
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Если уже авторизованы — на главную
  useEffect(() => {
    if (useAuthStore.getState().user) navigate("/profile", { replace: true });
  }, [navigate]);

  const oauth = (provider: string) => {
    window.location.href = `/api/oauth/${provider}/authorize?redirect=${encodeURIComponent(
      `${window.location.origin}/settings`,
    )}`;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        await login(username, password);
      } else {
        await register({ login: username, password, nickname, acceptPrivacy: consent });
      }
      notifySuccess("Авторизация выполнена успешно");
      navigate("/profile");
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-base p-4 sm:p-6">
      {/* Декоративный фон */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-accent/25 blur-3xl" />
        <div className="absolute -bottom-48 -right-32 h-[28rem] w-[28rem] rounded-full bg-fuchsia-500/15 blur-3xl" />
        <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl lg:grid-cols-[1.05fr_1fr]">
        {/* Брендовая панель */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#1b1035] via-[#2a1454] to-[#5b21b6] p-9 text-white lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-fuchsia-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-violet-400/20 blur-3xl" />

          <div className="relative flex items-center gap-3">
            <img src="/favicon.png" alt="" className="h-11 w-11 rounded-xl shadow-lg" />
            <div>
              <p className="text-lg font-bold tracking-tight">StreamPanel</p>
              <p className="text-xs text-white/60">Дашборд стримера</p>
            </div>
          </div>

          <div className="relative mt-10">
            <h2 className="text-2xl font-bold leading-tight">
              Всё для стрима — <br />
              <span className="bg-gradient-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
                в одном месте
              </span>
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/70">
              Подключайте платформы, управляйте чатами и донатами, рестримьте на несколько площадок и
              выводите красивые виджеты в OBS.
            </p>
          </div>

          <div className="relative mt-8 space-y-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-lg">
                  {f.icon}
                </span>
                <div>
                  <p className="text-sm font-semibold">{f.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/60">{f.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="relative mt-auto flex items-center gap-2 pt-8 text-[0.7rem] text-white/50">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Работает локально · соответствует 152-ФЗ
          </div>
        </div>

        {/* Форма */}
        <div className="p-6 sm:p-8">
          {banned && (
            <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-text-primary">
              <p className="font-semibold text-red-500">Аккаунт заблокирован</p>
              {reason && <p className="mt-1">Причина: {reason}</p>}
              <p className="mt-1">
                {until ? `До: ${new Date(until).toLocaleString("ru-RU")}` : "Блокировка бессрочная"}
              </p>
            </div>
          )}

          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <img src="/favicon.png" alt="" className="h-10 w-10 rounded-xl" />
            <div>
              <p className="text-base font-bold text-text-primary">StreamPanel</p>
              <p className="text-xs text-text-secondary">Дашборд стримера</p>
            </div>
          </div>

          <div className="mb-5">
            <h1 className="text-xl font-bold text-text-primary">
              {mode === "login" ? "Вход в StreamPanel" : "Регистрация"}
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              {mode === "login"
                ? "Войдите по логину или через подключённую платформу"
                : "Создайте аккаунт, чтобы начать работу"}
            </p>
          </div>

          <div className="mb-3 flex rounded-xl bg-panel p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                  mode === m ? "bg-surface text-text-primary shadow-sm" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {m === "login" ? "Вход" : "Регистрация"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3">
            {mode === "register" && (
              <div>
                <Label htmlFor="nickname">Никнейм</Label>
                <Input id="nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} required />
              </div>
            )}
            <div>
              <Label htmlFor="login">Логин</Label>
              <Input
                id="login"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
              />
            </div>
            <div>
              <Label htmlFor="password">Пароль</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>

            {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500">{error}</p>}

            <Button type="submit" disabled={!consent || loading} className="w-full">
              {loading ? "..." : mode === "login" ? "Войти" : "Создать аккаунт"}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-text-secondary">
            <span className="h-px flex-1 bg-border" />
            или через платформу
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!consent}
                title={consent ? undefined : "Сначала подтвердите согласие на обработку данных"}
                onClick={() => oauth(p.id)}
                className={`flex items-center gap-2 rounded-xl border border-border bg-panel/60 px-3 py-2.5 text-sm font-semibold text-text-primary transition-all hover:border-accent/40 hover:bg-panel disabled:cursor-not-allowed disabled:opacity-40 ${
                  p.id === "donationalerts" ? "col-span-2" : ""
                }`}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[0.6rem] font-bold text-white"
                  style={{ background: p.color }}
                >
                  {p.short}
                </span>
                <span className="truncate">Войти через {p.label}</span>
              </button>
            ))}
          </div>
          {!consent && (
            <p className="mt-2 text-center text-[0.7rem] text-text-secondary">
              Отметьте согласие ниже, чтобы разблокировать вход через платформы
            </p>
          )}

          <label className="mt-5 flex cursor-pointer items-start gap-2 rounded-xl border border-border/70 bg-panel/30 p-3 text-xs text-text-secondary">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-[#9146FF]"
            />
            <span>
              Я даю согласие на обработку персональных данных и принимаю условия{" "}
              <Link to="/privacy" className="text-accent hover:underline">
                Политики конфиденциальности
              </Link>{" "}
              и{" "}
              <Link to="/terms" className="text-accent hover:underline">
                Пользовательского соглашения
              </Link>
              .
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
