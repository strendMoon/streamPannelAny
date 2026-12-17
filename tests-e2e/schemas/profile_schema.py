"""Схемы для фичи profile_obs (профиль, OBS-токен, сетка Drag-and-Drop)."""
from __future__ import annotations

from typing import Any, Dict, Literal, Optional

from .auth_schema import UserDTO
from .base import BaseModelStrict


class PlatformFlags(BaseModelStrict):
    vkLive: bool
    youtube: bool
    twitch: bool
    donationalerts: bool
    kick: bool


class OAuthConnection(BaseModelStrict):
    provider: Literal["VK_LIVE", "YOUTUBE", "TWITCH", "DONATIONALERTS", "KICK"]
    providerUserId: str
    metadata: Optional[Dict[str, Any]]
    scope: Optional[str]
    expiresAt: Optional[str]
    createdAt: str


class ProfileData(BaseModelStrict):
    user: UserDTO
    platforms: PlatformFlags
    connections: list[OAuthConnection]
    obsWidgetToken: str
    obsChatUrl: str
    obsAlertsUrl: str


class ProfileResponse(BaseModelStrict):
    ok: Literal[True]
    data: ProfileData


class ReissueTokenData(BaseModelStrict):
    obsWidgetToken: str
    obsChatUrl: str
    obsAlertsUrl: str


class ReissueTokenResponse(BaseModelStrict):
    ok: Literal[True]
    data: ReissueTokenData


class LayoutModule(BaseModelStrict):
    x: int
    y: int
    w: int
    h: int
    visible: bool


class LayoutResponse(BaseModelStrict):
    layout: Dict[str, LayoutModule]
