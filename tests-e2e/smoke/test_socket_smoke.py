"""Smoke: базовое подключение к Socket.io по JWT."""
import pytest

from helpers.socket import connect_stream_socket


@pytest.mark.smoke
@pytest.mark.chat_ws
@pytest.mark.positive
def test_socket_connect_by_jwt(base_url, streamer_client):
    sio, _received = connect_stream_socket(base_url, token=streamer_client.access_token)
    try:
        assert sio.connected, "Socket.io должен быть подключён по JWT"
    finally:
        sio.disconnect()
