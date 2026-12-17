"""Regress > admin_negative: доступы, самобан, последний SUPERADMIN, инъекции."""
import pytest

from schemas.admin_schema import AdminUsersResponse
from schemas.base import assert_error, assert_response


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_streamer_access_admin_403(streamer_client):
    """USER не имеет доступа к админке."""
    resp = streamer_client.get("/api/admin/stats")
    assert_error(resp, 403, "FORBIDDEN")


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_anon_access_admin_401(anon_client):
    resp = anon_client.get("/api/admin/stats")
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_cannot_ban_self_400(admin_client):
    me = admin_client.get("/api/auth/me").json()["data"]["user"]
    resp = admin_client.post(
        f"/api/admin/users/{me['id']}/ban", json={"durationDays": 1, "reason": "self"}
    )
    assert_error(resp, 400, "SELF_BAN")


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_cannot_delete_self_400(admin_client):
    me = admin_client.get("/api/auth/me").json()["data"]["user"]
    resp = admin_client.delete(f"/api/admin/users/{me['id']}")
    assert_error(resp, 400, "SELF_DELETE")


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_demote_non_last_superadmin_ok(admin_client, create_user):
    """Супер-админов может быть несколько: понизить не-последнего SUPERADMIN можно.

    Раньше тест «нельзя понизить последнего супер-админа» демоутил самого Admin,
    что при наличии второго супер-админа реально понижало Admin (мутация данных).
    Теперь проверяем инвариант «множественные супер-админы» на временном пользователе.
    """
    u = create_user()
    promote = admin_client.patch(f"/api/admin/users/{u['id']}", json={"role": "SUPERADMIN"})
    assert promote.status_code == 200
    demote = admin_client.patch(f"/api/admin/users/{u['id']}", json={"role": "USER"})
    assert demote.status_code == 200


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_ban_unknown_user_404(admin_client):
    resp = admin_client.post(
        "/api/admin/users/nonexistent-id/ban", json={"durationDays": 1, "reason": "x"}
    )
    assert_error(resp, 404, "NOT_FOUND")


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.negative
def test_search_injection_no_crash(admin_client):
    """SQL/XSS-инъекция в строку поиска не должна ронять сервер (без 500)."""
    payload = "<script>alert(1)</script>' OR '1'='1"
    resp = admin_client.get("/api/admin/users", params={"search": payload})
    assert_response(resp, 200, AdminUsersResponse)
