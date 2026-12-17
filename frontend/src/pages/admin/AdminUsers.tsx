import { useEffect, useState } from "react";
import type { AdminStats, AdminUser } from "../../types";
import { banUser, deleteUser, getStats, listUsers, unbanUser, updateUser } from "../../api/admin";
import { extractError } from "../../lib/api";
import { Badge, Button, Card, Input, Label, Modal, Spinner } from "../../components/ui";

const DAY_PRESETS = [1, 3, 7, 10, 30, 60, 90, 120, 180, 240, 365];

function platformLabel(u: AdminUser): string {
  const parts: string[] = [];
  if (u.platforms.vkLive) parts.push("VK");
  if (u.platforms.youtube) parts.push("YT");
  if (u.platforms.twitch) parts.push("TW");
  if (u.platforms.donationalerts) parts.push("DA");
  return parts.length ? parts.join("·") : "—";
}

export function AdminUsers() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // бан
  const [banTarget, setBanTarget] = useState<AdminUser | null>(null);
  const [preset, setPreset] = useState<number | "forever" | "custom" | null>(7);
  const [customDays, setCustomDays] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [reason, setReason] = useState("");

  // редактирование
  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [editNickname, setEditNickname] = useState("");
  const [editRole, setEditRole] = useState("USER");

  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  const load = async (pageNum: number, searchTerm: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listUsers({ search: searchTerm || undefined, page: pageNum, pageSize: 20 });
      setUsers(res.items);
      setTotal(res.total);
      setPage(res.page);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getStats().then(setStats).catch(() => {});
  }, []);

  // Живой поиск с дебаунсом
  useEffect(() => {
    const t = setTimeout(() => void load(1, search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const submitBan = async () => {
    if (!banTarget || !reason.trim()) return;
    let payload: { durationDays?: number | null; customUntil?: string | null; reason: string };
    if (preset === "forever") payload = { durationDays: null, reason: reason.trim() };
    else if (preset === "custom") {
      if (customUntil) payload = { customUntil: new Date(customUntil).toISOString(), reason: reason.trim() };
      else if (customDays) payload = { durationDays: parseInt(customDays, 10), reason: reason.trim() };
      else return;
    } else if (typeof preset === "number") payload = { durationDays: preset, reason: reason.trim() };
    else return;

    await banUser(banTarget.id, payload);
    setBanTarget(null);
    setReason("");
    setCustomDays("");
    setCustomUntil("");
    setPreset(7);
    await load(page, search);
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    await updateUser(editTarget.id, { nickname: editNickname, role: editRole });
    setEditTarget(null);
    await load(page, search);
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    await deleteUser(deleteTarget.id);
    setDeleteTarget(null);
    await load(page, search);
  };

  const openEdit = (u: AdminUser) => {
    setEditTarget(u);
    setEditNickname(u.nickname);
    setEditRole(u.role);
  };

  return (
    <div className="space-y-4">
      {/* Статистика */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-2xl font-bold text-text-primary">{stats.users.total}</p>
            <p className="text-xs text-text-secondary">Всего пользователей</p>
          </Card>
          <Card className="p-4">
            <p className="text-2xl font-bold text-green-500">{stats.users.active}</p>
            <p className="text-xs text-text-secondary">Активных</p>
          </Card>
          <Card className="p-4">
            <p className="text-2xl font-bold text-red-500">{stats.users.banned}</p>
            <p className="text-xs text-text-secondary">Заблокировано</p>
          </Card>
          <Card className="p-4">
            <p className="text-2xl font-bold text-amber-500">{stats.unresolvedErrorsLast24h}</p>
            <p className="text-xs text-text-secondary">Ошибок за 24ч</p>
          </Card>
        </div>
      )}

      {/* Поиск */}
      <Input
        placeholder="Поиск по никнейму..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {error && <p className="text-sm text-red-500">{error}</p>}

      {/* Таблица */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase text-text-secondary">
              <th className="px-4 py-3">Пользователь</th>
              <th className="px-4 py-3">Роль</th>
              <th className="px-4 py-3">Статус</th>
              <th className="px-4 py-3">Бан до</th>
              <th className="px-4 py-3">Платформы</th>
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
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-secondary">
                  Пользователи не найдены
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium text-text-primary">{u.nickname}</p>
                    {u.banReason && <p className="text-xs text-text-secondary">Причина: {u.banReason}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={u.role === "SUPERADMIN" ? "purple" : "gray"}>{u.role}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge color={u.status === "ACTIVE" ? "green" : "red"}>{u.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-text-secondary">
                    {u.status === "BANNED" ? (u.bannedUntil ? new Date(u.bannedUntil).toLocaleDateString("ru-RU") : "Навсегда") : "—"}
                  </td>
                  <td className="px-4 py-3 text-text-secondary">{platformLabel(u)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => openEdit(u)}>
                        Изменить
                      </Button>
                      {u.status === "BANNED" ? (
                        <Button variant="secondary" onClick={() => { void unbanUser(u.id).then(() => load(page, search)); }}>
                          Разблокировать
                        </Button>
                      ) : (
                        <Button variant="secondary" onClick={() => setBanTarget(u)}>
                          Заблокировать
                        </Button>
                      )}
                      <Button variant="ghost" className="text-red-500" onClick={() => setDeleteTarget(u)}>
                        Удалить
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      {/* Пагинация */}
      <div className="flex items-center justify-between text-sm text-text-secondary">
        <span>Всего: {total}</span>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => load(page - 1, search)}>
            ← Назад
          </Button>
          <span className="self-center">стр. {page}</span>
          <Button variant="secondary" disabled={page * 20 >= total} onClick={() => load(page + 1, search)}>
            Вперёд →
          </Button>
        </div>
      </div>

      {/* Модал бана */}
      <Modal open={!!banTarget} onClose={() => setBanTarget(null)} title={`Блокировка: ${banTarget?.nickname}`}>
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-2">
            {DAY_PRESETS.map((d) => (
              <button
                key={d}
                onClick={() => setPreset(d)}
                className={`rounded border px-2 py-1.5 text-xs font-medium ${
                  preset === d ? "border-accent bg-accent/15 text-accent" : "border-border text-text-secondary hover:text-text-primary"
                }`}
              >
                {d}д
              </button>
            ))}
            <button
              onClick={() => setPreset("forever")}
              className={`rounded border px-2 py-1.5 text-xs font-medium ${
                preset === "forever" ? "border-accent bg-accent/15 text-accent" : "border-border text-text-secondary"
              }`}
            >
              Навсегда
            </button>
            <button
              onClick={() => setPreset("custom")}
              className={`rounded border px-2 py-1.5 text-xs font-medium ${
                preset === "custom" ? "border-accent bg-accent/15 text-accent" : "border-border text-text-secondary"
              }`}
            >
              Свой вариант
            </button>
          </div>

          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Дней</Label>
                <Input type="number" min={1} value={customDays} onChange={(e) => setCustomDays(e.target.value)} />
              </div>
              <div>
                <Label>Точная дата</Label>
                <Input type="datetime-local" value={customUntil} onChange={(e) => setCustomUntil(e.target.value)} />
              </div>
            </div>
          )}

          <div>
            <Label htmlFor="ban-reason">Причина блокировки</Label>
            <Input id="ban-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Например: нарушение правил чата" />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBanTarget(null)}>
              Отмена
            </Button>
            <Button variant="danger" onClick={submitBan} disabled={!reason.trim()}>
              Заблокировать
            </Button>
          </div>
        </div>
      </Modal>

      {/* Модал редактирования */}
      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title={`Редактировать: ${editTarget?.nickname}`}>
        <div className="space-y-3">
          <div>
            <Label htmlFor="edit-nickname">Никнейм</Label>
            <Input id="edit-nickname" value={editNickname} onChange={(e) => setEditNickname(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="edit-role">Роль</Label>
            <select
              id="edit-role"
              value={editRole}
              onChange={(e) => setEditRole(e.target.value)}
              className="w-full rounded border border-border bg-panel px-3 py-2 text-sm text-text-primary focus:outline-none"
            >
              <option value="USER">USER</option>
              <option value="SUPERADMIN">SUPERADMIN</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditTarget(null)}>
              Отмена
            </Button>
            <Button onClick={submitEdit}>Сохранить</Button>
          </div>
        </div>
      </Modal>

      {/* Модал удаления */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={`Удалить: ${deleteTarget?.nickname}?`}>
        <p className="mb-4 text-sm text-text-secondary">Действие необратимо.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Отмена
          </Button>
          <Button variant="danger" onClick={submitDelete}>
            Удалить
          </Button>
        </div>
      </Modal>
    </div>
  );
}
