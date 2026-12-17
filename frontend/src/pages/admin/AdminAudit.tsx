import { useEffect, useState } from "react";
import type { AuditLogEntry } from "../../types";
import { listAudit } from "../../api/admin";
import { extractError } from "../../lib/api";
import { Button, Card, Spinner } from "../../components/ui";

export function AdminAudit() {
  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (pageNum: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAudit({ page: pageNum, pageSize: 20 });
      setItems(res.items);
      setTotal(res.total);
      setPage(res.page);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(1);
  }, []);

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-500">{error}</p>}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase text-text-secondary">
              <th className="px-4 py-3">Действие</th>
              <th className="px-4 py-3">Админ</th>
              <th className="px-4 py-3">Объект</th>
              <th className="px-4 py-3">Детали</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Дата</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center">
                  <Spinner />
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-secondary">
                  Записей нет
                </td>
              </tr>
            ) : (
              items.map((a) => (
                <tr key={a.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-3 font-medium text-text-primary">{a.action}</td>
                  <td className="px-4 py-3 text-text-secondary">{a.admin?.nickname ?? "—"}</td>
                  <td className="px-4 py-3 text-text-secondary">
                    {a.targetType ? `${a.targetType}:${a.targetId?.slice(0, 8) ?? ""}` : "—"}
                  </td>
                  <td className="max-w-[280px] truncate px-4 py-3 text-xs text-text-secondary">
                    {typeof a.details === "string" ? a.details : JSON.stringify(a.details ?? {})}
                  </td>
                  <td className="px-4 py-3 text-text-secondary">{a.ipAddress ?? "—"}</td>
                  <td className="px-4 py-3 text-text-secondary">{new Date(a.createdAt).toLocaleString("ru-RU")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <div className="flex items-center justify-between text-sm text-text-secondary">
        <span>Всего: {total}</span>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => load(page - 1)}>
            ← Назад
          </Button>
          <span className="self-center">стр. {page}</span>
          <Button variant="secondary" disabled={page * 20 >= total} onClick={() => load(page + 1)}>
            Вперёд →
          </Button>
        </div>
      </div>
    </div>
  );
}
