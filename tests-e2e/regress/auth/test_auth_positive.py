"""Regress > auth: позитивные сценарии."""
import pytest

from schemas.auth_schema import LoginResponse, MeResponse, RefreshResponse
from schemas.base import SuccessStatusResponse, assert_response


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_login_admin_ok(base_url, anon_client):
    resp = anon_client.post("/api/auth/login", json={"login": "Admin", "password": "Admin"})
    assert_response(resp, 200, LoginResponse)
    data = resp.json()["data"]
    assert data["accessToken"]
    assert data["user"]["role"] == "superadmin"


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_login_streamer_ok(base_url, anon_client):
    resp = anon_client.post("/api/auth/login", json={"login": "Streamer", "password": "Streamer"})
    assert_response(resp, 200, LoginResponse)
    assert resp.json()["data"]["user"]["role"] == "user"


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_refresh_token_ok(streamer_client):
    """Refresh-токен из HttpOnly-cookie обновляет access-токен."""
    resp = streamer_client.post("/api/auth/refresh")
    assert_response(resp, 200, RefreshResponse)
    assert resp.json()["data"]["accessToken"]


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_me_ok(streamer_client):
    resp = streamer_client.get("/api/auth/me")
    assert_response(resp, 200, MeResponse)
    assert resp.json()["data"]["user"]["login"] == "Streamer"


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_consent_cookies_anon_ok(anon_client):
    """152-ФЗ: анонимная фиксация согласия на cookies."""
    resp = anon_client.post(
        "/api/consent", json={"consentType": "COOKIES", "documentVersion": "1.0"}
    )
    assert_response(resp, 200, SuccessStatusResponse)


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.positive
def test_consent_privacy_auth_ok(streamer_client):
    """152-ФЗ: фиксация согласия на обработку ПДн авторизованным пользователем."""
    resp = streamer_client.post(
        "/api/consent", json={"consentType": "PRIVACY_POLICY", "documentVersion": "1.0"}
    )
    assert_response(resp, 200, SuccessStatusResponse)
