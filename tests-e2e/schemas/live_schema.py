"""Схемы для фичи live: статусы платформ и локальный рестрим (/api/live)."""
from __future__ import annotations

from typing import Literal, Optional

from .base import BaseModelStrict

RestreamProvider = Literal["twitch", "youtube", "kick", "vk_live"]
TargetStatus = Literal["idle", "connecting", "active", "error", "disabled", "no_key"]
OverallStatus = Literal["unavailable", "idle", "no_targets", "connecting", "active", "partial", "error"]


class LivePlatformStatus(BaseModelStrict):
    provider: RestreamProvider
    label: str
    connected: bool
    live: bool
    viewers: Optional[int]
    subscribers: Optional[int]
    title: Optional[str]
    category: Optional[str]
    channelUrl: Optional[str]
    embedChannel: Optional[str] = None
    updatedAt: Optional[str]


class RestreamIngest(BaseModelStrict):
    url: str
    host: str
    port: int
    active: bool
    bitrateKbps: int
    fps: int
    width: int
    height: int
    startedAt: Optional[str]
    previewUrl: Optional[str] = None


class RestreamTargetStatus(BaseModelStrict):
    provider: RestreamProvider
    label: str
    streamKeySet: bool
    streamKeyTail: Optional[str]
    rtmpUrl: str
    defaultRtmpUrl: str
    requiresRtmpUrl: bool
    enabled: bool
    status: TargetStatus
    error: Optional[str]
    startedAt: Optional[str]
    restarts: int


class RestreamState(BaseModelStrict):
    available: bool
    error: Optional[str]
    ingest: RestreamIngest
    status: OverallStatus
    targets: list[RestreamTargetStatus]


class ObsMetrics(BaseModelStrict):
    connected: bool
    outputActive: bool
    cpuUsage: Optional[float] = None
    bitrateKbps: Optional[int] = None
    fps: Optional[float] = None
    durationSec: Optional[int] = None
    updatedAt: Optional[str] = None
    error: Optional[str] = None


class LiveOverviewData(BaseModelStrict):
    platforms: list[LivePlatformStatus]
    obsMetrics: ObsMetrics
    restream: RestreamState


class LiveOverviewResponse(BaseModelStrict):
    ok: Literal[True]
    data: LiveOverviewData
