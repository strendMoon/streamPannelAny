import { Link, useSearchParams } from "react-router-dom";

export function OAuthErrorPage() {
  const [params] = useSearchParams();
  const error = params.get("error") ?? "Неизвестная ошибка авторизации";

  return (
    <div className="flex min-h-screen items-center justify-center bg-base p-4">
      <div className="w-full max-w-md rounded-lg border border-red-500/40 bg-surface p-8 text-center shadow-xl">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded bg-red-500/15 text-2xl">
          ⚠️
        </span>
        <h1 className="mt-4 text-lg font-bold text-text-primary">Ошибка авторизации</h1>
        <p className="mt-2 text-sm text-text-secondary">{error}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link
            to="/login"
            className="rounded bg-accent px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Вернуться ко входу
          </Link>
        </div>
      </div>
    </div>
  );
}
