"""Smoke: работоспособность стенда (healthcheck, вход, Socket.io)."""
import pytest

from schemas.base import HealthResponse, assert_response
from schemas.auth_schema import LoginResponse, MeResponse
from schemas.profile_schema import ProfileResponse


@pytest.mark.smoke
@pytest.mark.positive
def test_healthcheck_ok(api_client):
    resp = api_client.get("/health")
    assert_response(resp, 200, HealthResponse)


@pytest.mark.smoke
@pytest.mark.positive
def test_admin_login(admin_client):
    """Вход суперпользователя Admin/Admin."""
    resp = admin_client.get("/api/auth/me")
    assert_response(resp, 200, MeResponse)
    assert resp.json()["data"]["user"]["role"] == "superadmin"


@pytest.mark.smoke
@pytest.mark.positive
def test_streamer_login(streamer_client):
    """Вход стримера Streamer/Streamer."""
    resp = streamer_client.get("/api/auth/me")
    assert_response(resp, 200, MeResponse)
    assert resp.json()["data"]["user"]["role"] == "user"


@pytest.mark.smoke
@pytest.mark.positive
def test_profile_available(streamer_client):
    """Профиль стримера доступен (платформы, OBS-токен, URL виджетов)."""
    resp = streamer_client.get("/api/profile")
    assert_response(resp, 200, ProfileResponse)
    data = resp.json()["data"]
    assert data["obsWidgetToken"], "obsWidgetToken не должен быть пустым"
    assert data["obsChatUrl"].endswith(f"/widget/chat/{data['obsWidgetToken']}")
