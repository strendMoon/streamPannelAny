"""Схемы для фичи auth (вход, refresh, согласие 152-ФЗ, профиль)."""
from __future__ import annotations

from typing import Literal, Optional

from .base import BaseModelStrict


class UserDTO(BaseModelStrict):
    id: str
    nickname: str
    login: str
    role: Literal["user", "superadmin"]
    status: Literal["active", "banned"]
    bannedUntil: Optional[str] = None
    banReason: Optional[str] = None
    forcePasswordChange: bool
    createdAt: str


class LoginData(BaseModelStrict):
    accessToken: str
    user: UserDTO


class LoginResponse(BaseModelStrict):
    ok: Literal[True]
    data: LoginData


class RefreshResponse(LoginResponse):
    pass


class MeData(BaseModelStrict):
    user: UserDTO


class MeResponse(BaseModelStrict):
    ok: Literal[True]
    data: MeData
