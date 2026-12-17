"""Regress > profile_obs: профиль, OBS-токен, сетка Drag-and-Drop."""
import pytest

from schemas.base import assert_response
from schemas.profile_schema import LayoutResponse, ProfileResponse, ReissueTokenResponse


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_get_profile_ok(streamer_client):
    resp = streamer_client.get("/api/profile")
    assert_response(resp, 200, ProfileResponse)
    data = resp.json()["data"]
    assert data["user"]["login"] == "Streamer"
    assert data["obsChatUrl"].endswith(f"/widget/chat/{data['obsWidgetToken']}")


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_get_layout_ok(streamer_client):
    resp = streamer_client.get("/api/workshop/layout")
    assert_response(resp, 200, LayoutResponse)
    layout = resp.json()["layout"]
    assert "unified_chat" in layout
    assert "donation_feed" in layout


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_update_layout_ok(streamer_client):
    """Частичное обновление координат сетки и валидация сохранения."""
    resp = streamer_client.put(
        "/api/workshop/layout",
        json={"layout": {"unified_chat": {"x": 3, "y": 2, "w": 6, "h": 9, "visible": True}}},
    )
    assert_response(resp, 200, LayoutResponse)
    assert resp.json()["layout"]["unified_chat"]["x"] == 3


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_reset_layout_ok(streamer_client):
    """Сброс сетки к дефолтной раскладке."""
    resp = streamer_client.post("/api/workshop/layout/reset")
    assert_response(resp, 200, LayoutResponse)
    # Дефолтная раскладка: unified_chat в (0, 0)
    assert resp.json()["layout"]["unified_chat"]["x"] == 0


@pytest.mark.regress
@pytest.mark.profile_obs
@pytest.mark.positive
def test_reissue_obs_token_ok(streamer_client):
    before = streamer_client.get("/api/profile").json()["data"]["obsWidgetToken"]
    resp = streamer_client.post("/api/profile/reissue-token")
    assert_response(resp, 200, ReissueTokenResponse)
    after = resp.json()["data"]["obsWidgetToken"]
    assert after and after != before, "Токен должен перевыпуститься (измениться)"
