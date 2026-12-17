"""Regress > chat_ws: история сообщений (stream:history) и виджет OBS.

После подключения (JWT или OBS-токен) сервер должен отдавать `stream:history`
с последними сообщениями — чтобы виджет/чат не пустовали при переподключении.
"""
import pytest

from helpers.socket import connect_socket_full, wait_for_history


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_history_delivered_on_jwt_connect(base_url, create_user):
    """JWT-сокет получает stream:history с полями messages и donations (списки)."""
    user = create_user()
    sio, _received, history = connect_socket_full(base_url, token=user["access_token"])
    try:
        assert sio.connected
        payload = wait_for_history(history, timeout=10)
        assert payload is not None, "stream:history не пришёл при подключении"
        assert isinstance(payload.get("messages"), list), "messages должен быть списком"
        assert isinstance(payload.get("donations"), list), "donations должен быть списком"
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.chat_ws
@pytest.mark.positive
def test_history_delivered_on_obs_connect(base_url, streamer_client):
    """OBS-виджет (read-only) также получает stream:history."""
    profile = streamer_client.get("/api/profile").json()["data"]
    sio, _received, history = connect_socket_full(base_url, obs_token=profile["obsWidgetToken"])
    try:
        assert sio.connected
        payload = wait_for_history(history, timeout=10)
        assert payload is not None, "stream:history не пришёл для OBS-виджета"
        assert isinstance(payload.get("messages"), list), "messages должен быть списком"
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_profile_contains_connections_list(streamer_client):
    """Профиль содержит поле connections (список подключённых OAuth-аккаунтов)."""
    data = streamer_client.get("/api/profile").json()["data"]
    assert "connections" in data
    assert isinstance(data["connections"], list)
