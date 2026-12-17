"""Схемы для фичи admin (статистика, пользователи, баны, логи ошибок, аудит)."""
from __future__ import annotations

from typing import Any, List, Literal, Optional

from .base import BaseModelStrict, PaginatedResponse
from .profile_schema import PlatformFlags


class AdminUserListItemDTO(BaseModelStrict):
    id: str
    nickname: str
    role: Literal["USER", "SUPERADMIN"]
    status: Literal["ACTIVE", "BANNED"]
    bannedUntil: Optional[str] = None
    banReason: Optional[str] = None
    platforms: PlatformFlags
    createdAt: str


class AdminUsersResponse(PaginatedResponse[AdminUserListItemDTO]):
    pass


class UsersStats(BaseModelStrict):
    total: int
    active: int
    banned: int


class PlatformCounts(BaseModelStrict):
    vkLive: int
    youtube: int
    twitch: int
    donationalerts: int
    kick: int


class AdminStatsResponse(BaseModelStrict):
    users: UsersStats
    platforms: PlatformCounts
    unresolvedErrorsLast24h: int


class SystemErrorItemDTO(BaseModelStrict):
    id: str
    service: Literal["api-gateway", "stream-worker"]
    level: Literal["ERROR", "WARN", "FATAL"]
    requestId: Optional[str] = None
    userId: Optional[str] = None
    routeOrSource: str
    message: str
    isResolved: bool
    createdAt: str


class SystemErrorDetailDTO(SystemErrorItemDTO):
    stackTrace: Optional[str] = None
    context: Optional[Any] = None


class SystemErrorsResponse(PaginatedResponse[SystemErrorItemDTO]):
    pass


class AdminRef(BaseModelStrict):
    id: str
    login: str
    nickname: str


class AuditLogItemDTO(BaseModelStrict):
    id: str
    action: str
    targetType: Optional[str] = None
    targetId: Optional[str] = None
    details: Any = None
    ipAddress: Optional[str] = None
    createdAt: str
    admin: Optional[AdminRef] = None


class AuditLogResponse(PaginatedResponse[AuditLogItemDTO]):
    pass


class ReissueTokenAdminResponse(BaseModelStrict):
    id: str
    obsWidgetToken: str


class CleanupErrorsResponse(BaseModelStrict):
    deletedCount: int


# Ответы ban/unban/patch — это DTO пользователя напрямую (без обёртки {ok,data})
class BanUserResponse(AdminUserListItemDTO):
    pass


class UnbanUserResponse(AdminUserListItemDTO):
    pass


class UpdateUserResponse(AdminUserListItemDTO):
    pass
