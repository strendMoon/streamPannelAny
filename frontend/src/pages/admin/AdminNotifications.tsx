import { useState } from "react";
import { broadcastNotification } from "../../api/admin";
import { extractError } from "../../lib/api";
import { notifySuccess } from "../../lib/notifications";
import { Button, Card, Input, Label } from "../../components/ui";

const LEVELS = [
  { id: "info", label: "Инфо", color: "text-accent" },
  { id: "success", label: "Успех", color: "text-green-500" },
  { id: "warning", label: "Предупреждение", color: "text-amber-500" },
  { id: "error", label: "Ошибка", color: "text-red-500" },
] as const;

/** Оповещение всех пользователей: онлайн получают сразу, офлайн — при входе. */
export function AdminNotifications() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState<"info" | "success" | "warning" | "error">("info");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const r = await broadcastNotification({
        title,
        message: message || undefined,
        level,
        type: "broadcast",
      });
      setResult(
        `Оповещение отправлено: всего ${r.delivered} пользователям (онлайн — ${r.online} сразу, остальные — при входе).`,
      );
      notifySuccess("Оповещение отправлено", `Получателей: ${r.delivered}`);
      setTitle("");
      setMessage("");
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-text-primary">Оповещение всех пользователей</h2>
      <p className="mt-1 text-sm text-text-secondary">
        Онлайн-пользователи получат уведомление мгновенно, офлайн — при следующем входе.
      </p>

      <form onSubmit={submit} className="mt-4 max-w-xl space-y-3">
        <div>
          <Label htmlFor="nt-title">Заголовок</Label>
          <Input id="nt-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </div>
        <div>
          <Label htmlFor="nt-message">Текст (необязательно)</Label>
          <Input id="nt-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />
        </div>
        <div>
          <Label>Уровень важности</Label>
          <div className="flex flex-wrap gap-2">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLevel(l.id)}
                className={`rounded border px-3 py-1.5 text-sm font-medium transition-colors ${
                  level === l.id
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-border bg-panel text-text-secondary hover:text-text-primary"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}
        {result && <p className="text-sm text-green-500">{result}</p>}

        <Button type="submit" disabled={loading || !title.trim()}>
          {loading ? "Отправка..." : "Отправить оповещение"}
        </Button>
      </form>
    </Card>
  );
}
