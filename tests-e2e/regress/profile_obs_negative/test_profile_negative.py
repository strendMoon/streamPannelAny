"""Regress > profile_obs_negative: невалидная сетка, неавторизованный доступ."""
import pytest

from schemas.base import assert_error


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.negative
def test_update_layout_negative_x_400(streamer_client):
    resp = streamer_client.put(
        "/api/workshop/layout",
        json={"layout": {"unified_chat": {"x": -1, "y": 0, "w": 6, "h": 9, "visible": True}}},
    )
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.negative
def test_update_layout_too_wide_400(streamer_client):
    resp = streamer_client.put(
        "/api/workshop/layout",
        json={"layout": {"unified_chat": {"x": 0, "y": 0, "w": 13, "h": 9, "visible": True}}},
    )
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.negative
def test_layout_unauthorized_401(anon_client):
    resp = anon_client.get("/api/workshop/layout")
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.negative
def test_profile_unauthorized_401(anon_client):
    resp = anon_client.get("/api/profile")
    assert_error(resp, 401, "UNAUTHORIZED")


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.negative
def test_reissue_token_unauthorized_401(anon_client):
    resp = anon_client.post("/api/profile/reissue-token")
    assert_error(resp, 401, "UNAUTHORIZED")
