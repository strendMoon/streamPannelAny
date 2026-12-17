"""Regress > live: негативные сценарии."""
import pytest

from schemas.base import assert_error


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.negative
def test_live_requires_auth(api_client):
    resp = api_client.get("/api/live")
    assert_error(resp, 401)


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.negative
def test_restream_invalid_rtmp_url(create_user):
    """Некорректный RTMP-адрес (не rtmp/rtmps) отклоняется."""
    user = create_user()
    resp = user["client"].put(
        "/api/live/restream",
        json={"targets": {"twitch": {"streamKey": "key-1234", "rtmpUrl": "http://evil.example/app"}}},
    )
    assert_error(resp, 400)


@pytest.mark.regress
@pytest.mark.live
@pytest.mark.negative
def test_restream_invalid_provider_and_too_long_key(create_user):
    """Неизвестная платформа и слишком длинный ключ отклоняются валидацией."""
    user = create_user()
    r1 = user["client"].put("/api/live/restream", json={"targets": {"youtube": {"streamKey": "k" * 501}}})
    assert_error(r1, 400)
    r2 = user["client"].put("/api/live/restream", json={"targets": {"unknown": {"streamKey": "x"}}})
    assert_error(r2, 400)
