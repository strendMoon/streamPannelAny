"""Хелпер подключения к Socket.io (авторизация по JWT или read-only obsWidgetToken)."""
from __future__ import annotations

import logging
from typing import List, Optional, Tuple

import socketio

logger = logging.getLogger("e2e.socket")


def connect_stream_socket(
    base_url: str,
    token: Optional[str] = None,
    obs_token: Optional[str] = None,
    timeout: int = 15,
) -> Tuple[socketio.Client, List[dict]]:
    """Подключается к `stream:event` и возвращает (клиент, список полученных событий).

    События складываются в список `received` — тест может дождаться нужного
    типа события с помощью `wait_for_event`.
    """
    sio = socketio.Client(reconnection=False)
    auth: dict = {}
    if token:
        auth["token"] = token
    if obs_token:
        auth["obsToken"] = obs_token

    received: List[dict] = []

    @sio.on("stream:event")
    def _on_event(data):  # noqa: ANN001
        logger.debug("stream:event: %s", data)
        received.append(data)

    sio.connect(base_url, auth=auth, transports=["websocket"], wait_timeout=timeout)
    logger.info("Socket.io подключён (token=%s, obs_token=%s)", bool(token), bool(obs_token))
    return sio, received


def wait_for_event(received: List[dict], event_type: str, timeout: float = 10) -> Optional[dict]:
    """Ожидает событие нужного типа в списке полученных событий.

    Принимает список (переданный по ссылке) — если событие ещё не пришло,
    блокируется до `timeout`, опрашивая список.
    """
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        for event in received:
            if event.get("type") == event_type:
                return event
        time.sleep(0.1)
    return None


def connect_socket_full(
    base_url: str,
    token: Optional[str] = None,
    obs_token: Optional[str] = None,
    timeout: int = 15,
) -> Tuple[socketio.Client, List[dict], List[dict]]:
    """Подключается к Socket.io и собирает `stream:event` И `stream:history`.

    Возвращает (клиент, события, история). История — список с payload `stream:history`
    (каждое `{ "messages": [...] }`), отправляемый сервером при подключении.
    """
    sio = socketio.Client(reconnection=False)
    auth: dict = {}
    if token:
        auth["token"] = token
    if obs_token:
        auth["obsToken"] = obs_token

    received: List[dict] = []
    history: List[dict] = []

    @sio.on("stream:event")
    def _on_event(data):  # noqa: ANN001
        received.append(data)

    @sio.on("stream:history")
    def _on_history(data):  # noqa: ANN001
        history.append(data)

    sio.connect(base_url, auth=auth, transports=["websocket"], wait_timeout=timeout)
    logger.info("Socket.io подключён (full: token=%s, obs_token=%s)", bool(token), bool(obs_token))
    return sio, received, history


def wait_for_history(history: List[dict], timeout: float = 10) -> Optional[dict]:
    """Ожидает первое событие `stream:history` (список отдан при подключении)."""
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        if history:
            return history[0]
        time.sleep(0.1)
    return None


def connect_notification_socket(
    base_url: str,
    token: Optional[str] = None,
    timeout: int = 15,
) -> Tuple[socketio.Client, List[dict]]:
    """Подключается по JWT и собирает события `notification`. Возвращает (клиент, список)."""
    sio = socketio.Client(reconnection=False)
    auth: dict = {"token": token} if token else {}
    notifications: List[dict] = []

    @sio.on("notification")
    def _on_notification(data):  # noqa: ANN001
        notifications.append(data)

    sio.connect(base_url, auth=auth, transports=["websocket"], wait_timeout=timeout)
    logger.info("Socket.io подключён (notifications: token=%s)", bool(token))
    return sio, notifications


def wait_for_notification(notifications: List[dict], timeout: float = 10) -> Optional[dict]:
    """Ожидает первое событие `notification`."""
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        if notifications:
            return notifications[0]
        time.sleep(0.1)
    return None
