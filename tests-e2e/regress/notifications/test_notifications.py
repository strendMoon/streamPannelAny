"""Regress > notifications: broadcast из админки, список, mark-read, доставка по Socket.io."""
import pytest

from helpers.socket import connect_notification_socket, wait_for_notification


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_broadcast_delivers_to_all(admin_client):
    """Админ рассылает оповещение — возвращается число доставленных пользователей."""
    resp = admin_client.post(
        "/api/admin/notifications/broadcast",
        json={"title": "Тех. работы", "message": "Сервис будет недоступен", "level": "warning"},
    )
    assert resp.status_code == 200
    delivered = resp.json()["delivered"]
    assert delivered >= 1


@pytest.mark.regress
@pytest.mark.admin
@pytest.mark.positive
def test_user_lists_and_reads_notifications(admin_client, streamer_client):
    """Пользователь видит broadcast-уведомление и может отметить его прочитанным."""
    admin_client.post(
        "/api/admin/notifications/broadcast",
        json={"title": "Привет стримерам", "message": "Новая фича", "level": "info"},
    )

    lst = streamer_client.get("/api/notifications").json()["data"]
    assert lst["unread"] >= 1
    assert any(n["title"] == "Привет стримерам" for n in lst["items"])

    # Отметить все прочитанными
    resp = streamer_client.post("/api/notifications/read-all")
    assert resp.status_code == 200

    lst2 = streamer_client.get("/api/notifications").json()["data"]
    assert lst2["unread"] == 0


@pytest.mark.regress
@pytest.mark.notifications
@pytest.mark.positive
def test_socket_notification_delivered_to_online(base_url, create_user, admin_client):
    """Онлайн-пользователь получает broadcast мгновенно через Socket.io (событие notification)."""
    user = create_user()
    sio, notifications = connect_notification_socket(base_url, token=user["access_token"])
    try:
        admin_client.post(
            "/api/admin/notifications/broadcast",
            json={"title": "Live-оповещение", "message": "Проверка доставки", "level": "success"},
        )
        n = wait_for_notification(notifications, timeout=10)
        assert n is not None, "Событие notification не пришло на сокет"
        assert n["title"] == "Live-оповещение"
    finally:
        sio.disconnect()


@pytest.mark.regress
@pytest.mark.notifications
@pytest.mark.positive
def test_offline_user_gets_on_connect(base_url, create_user, admin_client):
    """Офлайн-пользователь получает накопленные уведомления при подключении."""
    user = create_user()
    admin_client.post(
        "/api/admin/notifications/broadcast",
        json={"title": "Пока вы были офлайн", "message": "Догоняйте", "level": "info"},
    )
    # Пользователь не был онлайн — подключаемся и ждём доставку при входе
    sio, notifications = connect_notification_socket(base_url, token=user["access_token"])
    try:
        n = wait_for_notification(notifications, timeout=10)
        assert n is not None, "Непрочитанные уведомления не пришли при подключении"
        assert n["title"] == "Пока вы были офлайн"
    finally:
        sio.disconnect()
