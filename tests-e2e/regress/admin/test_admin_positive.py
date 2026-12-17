"""Regress > admin: статистика, поиск, баны, логи ошибок, аудит."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from schemas.admin_schema import (
    AdminStatsResponse,
    AdminUsersResponse,
    AuditLogResponse,
    BanUserResponse,
    ReissueTokenAdminResponse,
    SystemErrorsResponse,
    UnbanUserResponse,
)
from schemas.base import assert_response


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_stats_ok(admin_client):
    resp = admin_client.get("/api/admin/stats")
    assert_response(resp, 200, AdminStatsResponse)
    assert resp.json()["users"]["total"] >= 2  # Admin + Streamer из seed


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_users_list_ok(admin_client):
    resp = admin_client.get("/api/admin/users")
    assert_response(resp, 200, AdminUsersResponse)
    assert resp.json()["total"] >= 2


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_search_by_nickname_ok(admin_client):
    resp = admin_client.get("/api/admin/users", params={"search": "Стример"})
    assert_response(resp, 200, AdminUsersResponse)
    items = resp.json()["items"]
    assert any(u["nickname"] == "Стример" for u in items), "Стример должен находиться по никнейму"


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_ban_1day_ok(admin_client, create_user):
    user = create_user()
    resp = admin_client.post(
        f"/api/admin/users/{user['id']}/ban", json={"durationDays": 1, "reason": "regress"}
    )
    assert_response(resp, 200, BanUserResponse)
    body = resp.json()
    assert body["status"] == "BANNED"
    assert body["bannedUntil"] is not None


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_ban_forever_ok(admin_client, create_user):
    user = create_user()
    resp = admin_client.post(
        f"/api/admin/users/{user['id']}/ban", json={"durationDays": None, "reason": "forever"}
    )
    assert_response(resp, 200, BanUserResponse)
    assert resp.json()["bannedUntil"] is None  # null = навсегда


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_ban_custom_until_ok(admin_client, create_user):
    user = create_user()
    until = (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    resp = admin_client.post(
        f"/api/admin/users/{user['id']}/ban", json={"customUntil": until, "reason": "custom"}
    )
    assert_response(resp, 200, BanUserResponse)
    assert resp.json()["status"] == "BANNED"


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_unban_ok(admin_client, create_user):
    user = create_user()
    admin_client.post(f"/api/admin/users/{user['id']}/ban", json={"durationDays": 1, "reason": "x"})
    resp = admin_client.post(f"/api/admin/users/{user['id']}/unban")
    assert_response(resp, 200, UnbanUserResponse)
    assert resp.json()["status"] == "ACTIVE"


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_admin_reissue_token_ok(admin_client, create_user):
    user = create_user()
    resp = admin_client.post(f"/api/admin/users/{user['id']}/reissue-token")
    assert_response(resp, 200, ReissueTokenAdminResponse)
    assert resp.json()["obsWidgetToken"]


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_audit_log_ok(admin_client):
    resp = admin_client.get("/api/admin/audit")
    assert_response(resp, 200, AuditLogResponse)


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_system_errors_ok(admin_client):
    resp = admin_client.get("/api/admin/errors")
    assert_response(resp, 200, SystemErrorsResponse)
