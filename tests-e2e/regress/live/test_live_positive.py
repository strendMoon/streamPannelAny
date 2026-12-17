"""Regress > live: статусы платформ и настройки локального рестрима."""
import pytest

from schemas.base import ErrorResponse, assert_response, assert_error
from schemas.live_schema import LiveOverviewResponse


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.positive
def test_live_overview(create_user):
    """GET /api/live возвращает 4 платформы и состояние рестрима."""
    user = create_user()
    resp = assert_response(user["client"].get("/api/live"), 200, LiveOverviewResponse)
    data = resp.json()["data"]
    providers = [p["provider"] for p in data["platforms"]]
    assert providers == ["twitch", "youtube", "kick", "vk_live"]
    assert all(p["connected"] is False for p in data["platforms"])
    restream = data["restream"]
    assert restream["ingest"]["url"].startswith("rtmp://")
    assert [t["provider"] for t in restream["targets"]] == ["twitch", "youtube", "kick", "vk_live"]
    assert all(t["streamKeySet"] is False for t in restream["targets"])


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.positive
def test_restream_save_and_clear_key(create_user):
    """Ключ потока сохраняется зашифрованным, наружу отдаётся только хвост; очищается пустой строкой."""
    user = create_user()
    client = user["client"]

    resp = assert_response(
        client.put(
            "/api/live/restream",
            json={
                "targets": {
                    "twitch": {"streamKey": "live-secret-key-9876", "rtmpUrl": "rtmp://127.0.0.1:1936/live", "enabled": True},
                }
            },
        ),
        200,
        LiveOverviewResponse,
    )
    twitch = next(t for t in resp.json()["data"]["restream"]["targets"] if t["provider"] == "twitch")
    assert twitch["streamKeySet"] is True
    assert twitch["streamKeyTail"] == "9876"
    assert twitch["rtmpUrl"] == "rtmp://127.0.0.1:1936/live"
    assert "live-secret-key-9876" not in resp.text

    # Отключаем платформу, ключ остаётся
    resp2 = assert_response(
        client.put("/api/live/restream", json={"targets": {"twitch": {"enabled": False}}}),
        200,
        LiveOverviewResponse,
    )
    twitch2 = next(t for t in resp2.json()["data"]["restream"]["targets"] if t["provider"] == "twitch")
    assert twitch2["enabled"] is False
    assert twitch2["streamKeySet"] is True
    assert twitch2["status"] == "disabled"

    # Очищаем ключ и адрес
    resp3 = assert_response(
        client.put("/api/live/restream", json={"targets": {"twitch": {"streamKey": "", "rtmpUrl": ""}}}),
        200,
        LiveOverviewResponse,
    )
    twitch3 = next(t for t in resp3.json()["data"]["restream"]["targets"] if t["provider"] == "twitch")
    assert twitch3["streamKeySet"] is False
    assert twitch3["rtmpUrl"] == "rtmp://live.twitch.tv/app"


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.positive
def test_restream_vk_requires_rtmp_url(create_user):
    """Для VK Live при заданном ключе обязателен RTMP-адрес сервера."""
    user = create_user()
    client = user["client"]

    bad = client.put("/api/live/restream", json={"targets": {"vk_live": {"streamKey": "vk-key-1111"}}})
    assert_error(bad, 400)
    ErrorResponse.model_validate(bad.json())

    good = assert_response(
        client.put(
            "/api/live/restream",
            json={
                "targets": {
                    "vk_live": {"streamKey": "vk-key-1111", "rtmpUrl": "rtmp://example.vk.test/live"},
                }
            },
        ),
        200,
        LiveOverviewResponse,
    )
    vk = next(t for t in good.json()["data"]["restream"]["targets"] if t["provider"] == "vk_live")
    assert vk["streamKeySet"] is True
    assert vk["rtmpUrl"] == "rtmp://example.vk.test/live"
    assert vk["streamKeyTail"] == "1111"
