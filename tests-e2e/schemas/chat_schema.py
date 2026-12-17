"""Схемы для фичи chat_ws (рассылка сообщений, события Socket.io)."""
from __future__ import annotations

from typing import Annotated, List, Literal, Optional, Union

from pydantic import Field, TypeAdapter

from .base import BaseModelStrict

Provider = Literal["vk_live", "youtube", "twitch", "donationalerts", "kick"]


class DeliveryResult(BaseModelStrict):
    provider: Provider
    ok: bool
    error: Optional[str] = None


class ChatSendResultDTO(BaseModelStrict):
    requestId: str
    results: List[DeliveryResult]


# ---------------------------------------------------------------------------
# События Socket.io (канал `stream:event`)
# ---------------------------------------------------------------------------

class ChatMessageEvent(BaseModelStrict):
    type: Literal["chat.message"]
    userId: str
    provider: Provider
    channelId: str
    author: dict
    text: str
    sentAt: str


class DonationAlertEvent(BaseModelStrict):
    type: Literal["donation.alert"]
    userId: str
    provider: Provider
    amount: float
    currency: str
    username: str
    message: Optional[str] = None
    sentAt: str


class ProviderStatusEvent(BaseModelStrict):
    type: Literal["provider.status"]
    userId: str
    provider: Provider
    status: Literal["connected", "connecting", "disconnected", "error", "token_expired"]
    message: Optional[str] = None
    updatedAt: str


class ChatSendResultEvent(BaseModelStrict):
    type: Literal["chat.send_result"]
    userId: str
    requestId: str
    results: List[DeliveryResult]


UnifiedEventDTO = Annotated[
    Union[ChatMessageEvent, DonationAlertEvent, ProviderStatusEvent, ChatSendResultEvent],
    Field(discriminator="type"),
]

_unified_event_adapter: TypeAdapter[UnifiedEventDTO] = TypeAdapter(UnifiedEventDTO)


def validate_event(data: dict) -> UnifiedEventDTO:
    """Валидирует входящее событие Socket.io по дискриминатору `type`."""
    return _unified_event_adapter.validate_python(data)
