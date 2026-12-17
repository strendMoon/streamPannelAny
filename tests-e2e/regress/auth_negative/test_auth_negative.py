"""Regress > auth_negative: негативные сценарии (без 500-х)."""
import pytest

from helpers.api_client import ApiClient
from schemas.base import assert_error


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_login_wrong_password_401(anon_client):
    resp = anon_client.post(
        "/api/auth/login", json={"login": "Streamer", "password": "wrong-password"}
    )
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_login_empty_body_400(anon_client):
    resp = anon_client.post("/api/auth/login", json={})
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_me_with_fake_jwt_401(base_url):
    client = ApiClient(base_url, "invalid.token.signature")
    resp = client.get("/api/auth/me")
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_me_without_token_401(anon_client):
    resp = anon_client.get("/api/auth/me")
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_banned_user_login_403(admin_client, anon_client, create_user):
    """Вход заблокированного пользователя -> 403 BANNED."""
    user = create_user()
    ban = admin_client.post(
        f"/api/admin/users/{user['id']}/ban",
        json={"durationDays": 1, "reason": "negative test"},
    )
    assert ban.status_code == 200, ban.text

    resp = anon_client.post(
        "/api/auth/login", json={"login": user["login"], "password": user["password"]}
    )
    assert_error(resp, 403, "BANNED")


@pytest.mark.regress
@pytest.mark.auth
@pytest.mark.negative
def test_consent_privacy_without_auth_401(anon_client):
    """Согласие на ПДн без авторизации -> 401."""
    resp = anon_client.post(
        "/api/consent", json={"consentType": "PRIVACY_POLICY", "documentVersion": "1.0"}
    )
    assert_error(resp, 401, "AUTH_REQUIRED")
