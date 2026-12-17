import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { Profile } from "../types";
import { deleteAccount, getProfile, linkProvider, refreshPlatformData, unlinkProvider } from "../api/profile";
import { changePassword, logout } from "../api/auth";
import { useAuthStore } from "../store/auth";
import { extractError } from "../lib/api";
import { Badge, Button, Card, Input, Label, Modal, Spinner } from "../components/ui";
import { StatsPage } from "./MiscPages";

const PLATFORMS = [
  { key: "vk_live", flag: "vkLive", label: "VK Live", short: "VK", color: "#0077FF" },
  { key: "youtube", flag: "youtube", label: "YouTube", short: "YT", color: "#FF0000" },
  { key: "twitch", flag: "twitch", label: "Twitch", short: "TW", color: "#9146FF" },
  { key: "donationalerts", flag: "donationalerts", label: "DonationAlerts", short: "DA", color: "#F59E0B" },
  { key: "kick", flag: "kick", label: "Kick", short: "KK", color: "#53FC18" },
] as const;

function fmtCount(n: number): string {
  return new Intl.NumberFormat("ru-RU").format(n);
}

export function ProfilePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const oauthSuccess = params.get("oauth") === "success";
  const user = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwLoading, setPwLoading] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setProfile(await getProfile());
    } catch (err) {
      setError(extractError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onUnlink = async (provider: string) => {
    await unlinkProvider(provider);
    await load();
  };

  const onLink = async (provider: string) => {
    setLinking(provider);
    setError(null);
    try {
      const url = await linkProvider(provider);
      window.location.href = url;
    } catch (err) {
      setError(extractError(err));
      setLinking(null);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      setProfile(await refreshPlatformData());
    } catch (err) {
      setError(extractError(err));
    } finally {
      setRefreshing(false);
    }
  };

  const onChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwLoading(true);
    try {
      await changePassword(currentPw, newPw);
      setPwMsg("Пароль успешно изменён");
      setCurrentPw("");
      setNewPw("");
      if (user) useAuthStore.getState().setUser({ ...user, forcePasswordChange: false });
    } catch (err) {
      setPwMsg(extractError(err));
    } finally {
      setPwLoading(false);
    }
  };

  const onDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      await deleteAccount();
      await logout();
      navigate("/login");
    } catch (err) {
      setError(extractError(err));
      setDeleteLoading(false);
    }
  };

  if (error && !profile) {
    return <div className="py-10 text-center text-text-secondary">{error}</div>;
  }
  if (!profile) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }

  const youtube = profile.connections.find((c) => c.provider === "YOUTUBE");
  const yt = youtube?.metadata as
    | {
        channelTitle?: string;
        channelUrl?: string;
        channelId?: string;
        avatarUrl?: string;
        subscriberCount?: number;
        videoCount?: number;
        viewCount?: number;
        hiddenSubscriberCount?: boolean;
        email?: string | null;
      }
    | null
    | undefined;

  const twitch = profile.connections.find((c) => c.provider === "TWITCH");
  const tw = twitch?.metadata as
    | {
        login?: string;
        displayName?: string;
        avatarUrl?: string;
        description?: string;
        viewCount?: number;
        broadcasterType?: string;
        followers?: number;
        createdAt?: string;
        channelUrl?: string;
      }
    | null
    | undefined;

  const vk = profile.connections.find((c) => c.provider === "VK_LIVE");
  const v = vk?.metadata as
    | {
        displayName?: string;
        avatarUrl?: string;
        description?: string;
        status?: string;
        subscriberCount?: number;
        channelUrl?: string;
        isVerifiedStreamer?: boolean;
      }
    | null
    | undefined;

  const kick = profile.connections.find((c) => c.provider === "KICK");
  const kk = kick?.metadata as
    | {
        displayName?: string;
        avatarUrl?: string;
        email?: string | null;
        slug?: string | null;
        channelUrl?: string | null;
        description?: string | null;
        streamTitle?: string | null;
        category?: string | null;
        isLive?: boolean;
        viewerCount?: number;
        subscriberCount?: number;
      }
    | null
    | undefined;

  const avatarUrl = profile.connections
    .map((c) => c.metadata?.avatarUrl)
    .find((u): u is string => typeof u === "string" && u.length > 0);
  const connectedCount = PLATFORMS.filter((p) => profile.platforms[p.flag]).length;

  return (
    <div className="space-y-6">
      {oauthSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-green-500/40 bg-green-500/10 p-3 text-sm text-text-primary">
          <span>✅</span> Авторизация выполнена успешно
        </div>
      )}

      {/* Карточка пользователя */}
      <Card className="relative overflow-hidden p-6">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-accent/15 via-transparent to-fuchsia-500/10" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-accent to-fuchsia-500 text-2xl font-bold text-white shadow-lg">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                profile.user.nickname.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-text-primary">{profile.user.nickname}</h1>
              <p className="text-sm text-text-secondary">@{profile.user.login}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge color={profile.user.role === "superadmin" ? "purple" : "gray"}>
                  {profile.user.role === "superadmin" ? "SUPERADMIN" : "USER"}
                </Badge>
                <span className="text-xs text-text-secondary">
                  Подключено платформ: {connectedCount} из {PLATFORMS.length}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Платформы */}
      <Card className="p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Подключённые платформы</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              Привяжите сервисы через OAuth для чатов, донатов и статусов эфиров
            </p>
          </div>
          <Button variant="secondary" onClick={() => void onRefresh()} disabled={refreshing}>
            {refreshing ? "Обновление..." : "↻ Обновить данные"}
          </Button>
        </div>
        {error && <p className="mb-3 text-sm text-red-500">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {PLATFORMS.map((p) => {
            const connected = profile.platforms[p.flag];
            return (
              <div
                key={p.key}
                className={`flex flex-col gap-3 rounded-xl border p-4 transition-all ${
                  connected ? "border-border bg-panel/50" : "border-border/60 bg-panel/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-inner"
                      style={{ background: p.color }}
                    >
                      {p.short}
                    </span>
                    <div>
                      <p className="font-semibold text-text-primary">{p.label}</p>
                      <Badge color={connected ? "green" : "gray"}>
                        {connected ? "Подключено" : "Не подключено"}
                      </Badge>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  {connected ? (
                    <Button variant="ghost" className="border border-border" onClick={() => void onUnlink(p.key)}>
                      Отвязать
                    </Button>
                  ) : (
                    <Button onClick={() => void onLink(p.key)} disabled={linking === p.key}>
                      {linking === p.key ? "Переход..." : "Привязать"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Данные YouTube-канала */}
      {youtube && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-red-500/10 to-transparent px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF0000] text-xs font-bold text-white">
                YT
              </span>
              <div>
                <h2 className="text-base font-semibold text-text-primary">YouTube-канал</h2>
                <p className="text-xs text-text-secondary">Данные получены из Google при авторизации</p>
              </div>
            </div>
            {yt?.channelUrl && (
              <a
                href={yt.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent/40"
              >
                Открыть канал ↗
              </a>
            )}
          </div>
          <div className="p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Подписчики</p>
                <p className="mt-1 text-lg font-bold text-text-primary">
                  {yt?.hiddenSubscriberCount ? "Скрыто" : fmtCount(yt?.subscriberCount ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Видео</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(yt?.videoCount ?? 0)}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Просмотры</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(yt?.viewCount ?? 0)}</p>
              </div>
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-secondary">Название канала</dt>
                <dd className="text-sm font-medium text-text-primary">{yt?.channelTitle ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Ссылка</dt>
                <dd className="text-sm">
                  {yt?.channelUrl ? (
                    <a href={yt.channelUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {yt.channelUrl}
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">ID канала</dt>
                <dd className="break-all text-sm font-mono text-text-secondary">{yt?.channelId ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Google-аккаунт (email)</dt>
                <dd className="text-sm text-text-secondary">{yt?.email ?? "—"}</dd>
              </div>
            </dl>
          </div>
        </Card>
      )}

      {/* Данные Twitch-канала */}
      {twitch && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-[#9146FF]/15 to-transparent px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#9146FF] text-xs font-bold text-white">
                TW
              </span>
              <div>
                <h2 className="text-base font-semibold text-text-primary">Twitch-канал</h2>
                <p className="text-xs text-text-secondary">Данные получены из Twitch при авторизации</p>
              </div>
            </div>
            {tw?.channelUrl && (
              <a
                href={tw.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent/40"
              >
                Открыть канал ↗
              </a>
            )}
          </div>
          <div className="p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Фолловеры</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(tw?.followers ?? 0)}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Просмотры канала</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(tw?.viewCount ?? 0)}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Тип канала</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">{tw?.broadcasterType || "—"}</p>
              </div>
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-secondary">Название канала</dt>
                <dd className="text-sm font-medium text-text-primary">{tw?.displayName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Логин</dt>
                <dd className="text-sm text-text-secondary">{tw?.login ? `@${tw.login}` : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Ссылка</dt>
                <dd className="text-sm">
                  {tw?.channelUrl ? (
                    <a href={tw.channelUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {tw.channelUrl}
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-text-secondary">Описание</dt>
                <dd className="text-sm text-text-secondary">{tw?.description || "—"}</dd>
              </div>
            </dl>
          </div>
        </Card>
      )}

      {/* Данные VK Video Live */}
      {vk && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-[#0077FF]/15 to-transparent px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0077FF] text-xs font-bold text-white">
                VK
              </span>
              <div>
                <h2 className="text-base font-semibold text-text-primary">VK Video Live канал</h2>
                <p className="text-xs text-text-secondary">Данные получены из VK при авторизации</p>
              </div>
            </div>
            {v?.channelUrl && (
              <a
                href={v.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent/40"
              >
                Открыть канал ↗
              </a>
            )}
          </div>
          <div className="p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Подписчики</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(v?.subscriberCount ?? 0)}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Статус</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">{v?.status || "—"}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Верифицирован</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">{v?.isVerifiedStreamer ? "Да" : "Нет"}</p>
              </div>
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-secondary">Название канала</dt>
                <dd className="text-sm font-medium text-text-primary">{v?.displayName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Ссылка</dt>
                <dd className="text-sm">
                  {v?.channelUrl ? (
                    <a href={v.channelUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {v.channelUrl}
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-text-secondary">Описание</dt>
                <dd className="text-sm text-text-secondary">{v?.description || "—"}</dd>
              </div>
            </dl>
          </div>
        </Card>
      )}

      {/* Данные Kick-канала */}
      {kick && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-[#53FC18]/10 to-transparent px-6 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#53FC18] text-xs font-bold text-black">
                KK
              </span>
              <div>
                <h2 className="text-base font-semibold text-text-primary">Kick-канал</h2>
                <p className="text-xs text-text-secondary">Данные получены из Kick при авторизации</p>
              </div>
            </div>
            {kk?.channelUrl && (
              <a
                href={kk.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-accent/40"
              >
                Открыть канал ↗
              </a>
            )}
          </div>
          <div className="p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Подписчики</p>
                <p className="mt-1 text-lg font-bold text-text-primary">{fmtCount(kk?.subscriberCount ?? 0)}</p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Статус эфира</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">
                  {kk?.isLive ? `В эфире · ${fmtCount(kk?.viewerCount ?? 0)} зрителей` : "Не в эфире"}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-panel/40 p-4">
                <p className="text-xs text-text-secondary">Категория</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">{kk?.category || "—"}</p>
              </div>
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-secondary">Название канала</dt>
                <dd className="text-sm font-medium text-text-primary">{kk?.displayName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Ссылка</dt>
                <dd className="text-sm">
                  {kk?.channelUrl ? (
                    <a href={kk.channelUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {kk.channelUrl}
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-secondary">Email</dt>
                <dd className="text-sm text-text-secondary">{kk?.email || "—"}</dd>
              </div>
              {kk?.streamTitle && (
                <div>
                  <dt className="text-xs text-text-secondary">Название стрима</dt>
                  <dd className="text-sm text-text-secondary">{kk.streamTitle}</dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-xs text-text-secondary">Описание</dt>
                <dd className="text-sm text-text-secondary">{kk?.description || "—"}</dd>
              </div>
            </dl>
          </div>
        </Card>
      )}

      {/* Безопасность */}
      <Card className="p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-panel text-lg">
            🔒
          </span>
          <div>
            <h2 className="text-base font-semibold text-text-primary">Смена пароля</h2>
            <p className="text-xs text-text-secondary">Обновите пароль для входа по логину</p>
          </div>
        </div>
        <form onSubmit={onChangePassword} className="grid max-w-2xl gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="current">Текущий пароль</Label>
            <Input id="current" type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="new">Новый пароль</Label>
            <Input id="new" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} minLength={8} required />
          </div>
          {pwMsg && <p className="text-sm text-text-secondary sm:col-span-2">{pwMsg}</p>}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pwLoading}>
              {pwLoading ? "..." : "Сменить пароль"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Статистика */}
      <StatsPage />

      {/* Удаление аккаунта */}
      <Card className="border-red-500/30 bg-red-500/[0.03] p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-lg">
            ⚠️
          </span>
          <div>
            <h2 className="mb-2 text-base font-semibold text-text-primary">Отзыв согласия и удаление аккаунта</h2>
            <p className="mb-3 text-sm text-text-secondary">
              При удалении аккаунта все ваши персональные данные будут безвозвратно удалены в соответствии с 152-ФЗ.
            </p>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              Отозвать согласие и удалить аккаунт
            </Button>
          </div>
        </div>
      </Card>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Удалить аккаунт?">
        <p className="mb-4 text-sm text-text-secondary">
          Это действие необратимо. Все данные (профиль, OAuth-привязки, настройки) будут удалены.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Отмена
          </Button>
          <Button variant="danger" onClick={onDeleteAccount} disabled={deleteLoading}>
            {deleteLoading ? "Удаление..." : "Удалить навсегда"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
