"""Regress > chat_ws: Socket.io (JWT/OBS), изоляция комнат, рассылка сообщений."""
import time

import pytest

from helpers.socket import connect_stream_socket, wait_for_event
from schemas.base import assert_response
from schemas.chat_schema import ChatSendResultDTO


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_socket_connect_by_jwt(base_url, streamer_client):
    sio, _received = connect_stream_socket(base_url, token=streamer_client.access_token)
    try:
        assert sio.connected
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_socket_connect_by_obs_token(base_url, streamer_client):
    """OBS-виджет подключается read-only по obsWidgetToken."""
    profile = streamer_client.get("/api/profile").json()["data"]
    sio, _received = connect_stream_socket(base_url, obs_token=profile["obsWidgetToken"])
    try:
        assert sio.connected
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_send_message_all_chats_ok(streamer_client):
    resp = streamer_client.post(
        "/api/chat/send", json={"message": "привет всем", "providers": ["twitch", "youtube", "vk_live"]}
    )
    assert_response(resp, 200, ChatSendResultDTO)
    assert resp.json()["requestId"]


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_send_result_event_delivered(base_url, create_user):
    """Полный цикл: REST -> Redis -> worker -> Socket.io (chat.send_result)."""
    user = create_user()
    sio, received = connect_stream_socket(base_url, token=user["access_token"])
    try:
        resp = user["client"].post(
            "/api/chat/send", json={"message": "пинг", "providers": ["twitch"]}
        )
        assert resp.status_code == 200
        request_id = resp.json()["requestId"]

        event = wait_for_event(received, "chat.send_result", timeout=10)
        assert event is not None, "Событие chat.send_result не пришло на сокет"
        assert event["requestId"] == request_id
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_room_isolation(base_url, create_user):
    """События одного стримера не утекают в комнату другого."""
    user_a = create_user()
    user_b = create_user()
    sio_a, events_a = connect_stream_socket(base_url, token=user_a["access_token"])
    sio_b, events_b = connect_stream_socket(base_url, token=user_b["access_token"])
    try:
        resp = user_a["client"].post(
            "/api/chat/send", json={"message": "изоляция", "providers": ["twitch"]}
        )
        assert resp.status_code == 200
        request_id = resp.json()["requestId"]

        event = wait_for_event(events_a, "chat.send_result", timeout=10)
        assert event is not None and event["requestId"] == request_id

        time.sleep(1.0)
        leaked = any(
            e.get("type") == "chat.send_result" and e.get("requestId") == request_id
            for e in events_b
        )
        assert not leaked, "Событие утекло в комнату другого пользователя"
    finally:
        sio_a.disconnect()
        sio_b.disconnect()
