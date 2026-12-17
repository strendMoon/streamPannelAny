"""Regress > widgets: настройки виджетов (GET/PUT /api/widgets/settings)."""
import pytest


@pytest.mark.regress
@pytest.mark.widgets
@pytest.mark.positive
def test_get_widget_settings_default(streamer_client):
    """Настройки виджетов возвращаются со значениями по умолчанию."""
    resp = streamer_client.get("/api/widgets/settings")
    assert resp.status_code == 200
    da = resp.json()["data"]["donationalerts"]
    assert da["showName"] is True
    assert da["showMessage"] is True
    assert da["showAmount"] is True
    assert da["fontSize"] == 20


@pytest.mark.regress
@pytest.mark.widgets
@pytest.mark.positive
def test_update_widget_settings(streamer_client):
    """Частичное обновление настроек виджета DonationAlerts."""
    resp = streamer_client.put(
        "/api/widgets/settings",
        json={"donationalerts": {"fontSize": 28, "showAmount": False, "accentColor": "#ffcc00"}},
    )
    assert resp.status_code == 200
    da = resp.json()["data"]["donationalerts"]
    assert da["fontSize"] == 28
    assert da["showAmount"] is False
    assert da["accentColor"] == "#ffcc00"
    # остальные поля сохраняются
    assert da["showName"] is True
    # восстанавливаем
    streamer_client.put(
        "/api/widgets/settings",
        json={"donationalerts": {"fontSize": 20, "showAmount": True, "accentColor": "#9146ff"}},
    )


@pytest.mark.regress
@pytest.mark.widgets
@pytest.mark.positive
def test_widget_embed_settings(create_user):
    """Индивидуальные настройки OBS-виджета и уникальная ссылка /widget/<id>/<token>."""
    user = create_user()
    client = user["client"]

    r = client.get("/api/widgets/embed/unified_chat")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["widgetId"] == "unified_chat"
    assert "/widget/unified_chat/" in data["embedUrl"]
    assert data["settings"]["bgOpacity"] == 0

    r2 = client.put(
        "/api/widgets/embed/unified_chat",
        json={
            "bgOpacity": 35,
            "fontSize": 26,
            "width": 480,
            "height": 640,
            "textAlign": "center",
            "verticalAlign": "middle",
            "nicknameColor": "#22c55e",
            "textColor": "#f59e0b",
            "showEmojis": False,
        },
    )
    assert r2.status_code == 200
    s = r2.json()["data"]["settings"]
    assert s["bgOpacity"] == 35
    assert s["textAlign"] == "center"
    assert s["showEmojis"] is False

    # Настройки другого виджета не изменились
    r3 = client.get("/api/widgets/embed/chat_twitch")
    assert r3.status_code == 200
    assert "/widget/chat_twitch/" in r3.json()["data"]["embedUrl"]
    assert r3.json()["data"]["settings"]["fontSize"] == 20

    # Общие настройки виджетов содержат карту embed-настроек
    r4 = client.get("/api/widgets/settings")
    assert r4.status_code == 200
    assert r4.json()["data"]["widgets"]["unified_chat"]["fontSize"] == 26


@pytest.mark.regress
@pytest.mark.widgets
@pytest.mark.negative
def test_widget_embed_settings_validation(create_user):
    user = create_user()
    client = user["client"]
    assert client.get("/api/widgets/embed/unknown").status_code in (400, 404)
    bad = client.put("/api/widgets/embed/unified_chat", json={"bgOpacity": 500})
    assert bad.status_code == 400
    bad_color = client.put("/api/widgets/embed/unified_chat", json={"nicknameColor": "red"})
    assert bad_color.status_code == 400
