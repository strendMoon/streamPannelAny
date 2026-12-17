import { useEffect, useState } from "react";
import type { ErrorLog, ErrorLogDetail } from "../../types";
import { getErrorDetail, listErrors, resolveError } from "../../api/admin";
import { extractError } from "../../lib/api";
import { Badge, Button, Card, Modal, Spinner } from "../../components/ui";

const levelColor: Record<string, "red" | "amber" | "gray"> = {
  ERROR: "red",
  WARN: "amber",
  FATAL: "red",
};

export function AdminErrors() {
  const [items, setItems] = useState<ErrorLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [service, setService] = useState("");
  const [level, setLevel] = useState("");
  const [resolved, setResolved] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ErrorLogDetail | null>(null);

  const load = async (pageNum: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listErrors({
        service: service || undefined,
        level: level || undefined,
        isResolved: resolved === "" ? undefined : resolved === "true",
        page: pageNum,
        pageSize: 20,
      });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, level, resolved]);

  const openDetail = async (id: string) => {
    try {
      setDetail(await getErrorDetail(id));
    } catch (err) {
      setError(extractError(err));
    }
  };

  const onResolve = async (id: string) => {
    await resolveError(id);
    void load(page);
  };

  const selectCls =
    "rounded border border-border bg-panel px-2 py-1.5 text-sm text-text-primary focus:outline-none";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <select className={selectCls} value={service} onChange={(e) => setService(e.target.value)}>
          <option value="">Все сервисы</option>
          <option value="api-gateway">api-gateway</option>
          <option value="stream-worker">stream-worker</option>
        </select>
        <select className={selectCls} value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">Все уровни</option>
          <option value="ERROR">ERROR</option>
          <option value="WARN">WARN</option>
          <option value="FATAL">FATAL</option>
        </select>
        <select className={selectCls} value={resolved} onChange={(e) => setResolved(e.target.value)}>
          <option value="">Все</option>
          <option value="false">Нерешённые</option>
          <option value="true">Решённые</option>
        </select>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase text-text-secondary">
              <th className="px-4 py-3">Сервис</th>
              <th className="px-4 py-3">Уровень</th>
              <th className="px-4 py-3">Источник</th>
              <th className="px-4 py-3">Сообщение</th>
              <th className="px-4 py-3">Статус</th>
              <th className="px-4 py-3 text-right">Действия</th>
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
                  Ошибок нет
                </td>
              </tr>
            ) : (
              items.map((e) => (
                <tr key={e.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-3 text-text-secondary">{e.service}</td>
                  <td className="px-4 py-3">
                    <Badge color={levelColor[e.level] ?? "gray"}>{e.level}</Badge>
                  </td>
                  <td className="px-4 py-3 text-text-secondary">{e.routeOrSource}</td>
                  <td className="max-w-[300px] truncate px-4 py-3 text-text-primary">{e.message}</td>
                  <td className="px-4 py-3">
                    <Badge color={e.isResolved ? "green" : "red"}>{e.isResolved ? "решена" : "открыта"}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => openDetail(e.id)}>
                        Stack
                      </Button>
                      {!e.isResolved && (
                        <Button variant="secondary" onClick={() => onResolve(e.id)}>
                          Исправлено
                        </Button>
                      )}
                    </div>
                  </td>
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

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Стек ошибки">
        {detail && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Badge color={levelColor[detail.level] ?? "gray"}>{detail.level}</Badge>
              <Badge color="gray">{detail.service}</Badge>
              <Badge color="gray">{detail.requestId ?? "no requestId"}</Badge>
            </div>
            <p className="text-sm text-text-primary">{detail.message}</p>
            <pre className="max-h-64 overflow-auto rounded border border-border bg-panel p-3 text-xs text-text-secondary">
              {detail.stackTrace ?? "Нет стек-трейса"}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
