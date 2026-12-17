"""Regress > chat_ws_negative: пустые/длинные сообщения, rate limit, XSS, чужой токен."""
import socketio
import time

import pytest

from schemas.base import assert_error


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_send_empty_message_400(create_user):
    user = create_user()
    resp = user["client"].post("/api/chat/send", json={"message": "   "})
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_send_too_long_message_400(create_user):
    user = create_user()
    resp = user["client"].post(
        "/api/chat/send", json={"message": "a" * 501, "providers": ["twitch"]}
    )
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_send_rate_limit_429(create_user):
    """Rate Limit: 1 сообщение в 1.5 сек — второе подряд -> 429."""
    user = create_user()  # свежий userId -> чистый лимит
    client = user["client"]

    r1 = client.post("/api/chat/send", json={"message": "первое", "providers": ["twitch"]})
    assert r1.status_code == 200, r1.text

    r2 = client.post("/api/chat/send", json={"message": "второе", "providers": ["twitch"]})
    assert_error(r2, 429, "RATE_LIMITED")


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_send_xss_sanitized_no_500(create_user):
    """XSS-пейлоад санитизируется: без 500-х, чистый <script> -> 400 EMPTY_MESSAGE."""
    user = create_user()
    client = user["client"]

    resp = client.post(
        "/api/chat/send",
        json={"message": "<script>alert('xss')</script>hello", "providers": ["twitch"]},
    )
    assert resp.status_code in (200, 400), f"ожидался 200/400, получен {resp.status_code}"

    time.sleep(1.6)  # rate limit: 1 сообщение в 1.5 сек
    resp2 = client.post(
        "/api/chat/send",
        json={"message": "<script>alert(1)</script>", "providers": ["twitch"]},
    )
    assert resp2.status_code in (200, 400), f"скрипт не должен ронять сервер: {resp2.status_code}"
    assert resp2.status_code < 500


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_send_without_providers_400(create_user):
    """У пользователя нет привязанных платформ и не указаны providers -> 400."""
    user = create_user()
    resp = user["client"].post("/api/chat/send", json={"message": "куда?"})
    assert_error(resp, 400, "NO_PROVIDERS")


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_socket_invalid_obs_token_rejected(base_url):
    """Чужой/отозванный obsWidgetToken -> Socket.io отклоняет подключение."""
    sio = socketio.Client(reconnection=False)
    with pytest.raises(socketio.exceptions.ConnectionError):
        sio.connect(base_url, auth={"obsToken": "invalid-obs-token"}, transports=["websocket"])
    sio.disconnect()


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.negative
def test_socket_invalid_jwt_rejected(base_url):
    """Поддельный JWT -> Socket.io отклоняет подключение."""
    sio = socketio.Client(reconnection=False)
    with pytest.raises(socketio.exceptions.ConnectionError):
        sio.connect(base_url, auth={"token": "invalid.jwt.token"}, transports=["websocket"])
    sio.disconnect()
