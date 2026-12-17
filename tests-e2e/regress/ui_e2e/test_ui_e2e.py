"""Regress > ui_e2e: Playwright — 152-ФЗ (cookie/согласие), тема, Мастерская."""
import pytest

from helpers.api_client import ApiClient


def login_via_ui(page, base_url: str, login: str, password: str) -> None:
    """UI-вход: чекбокс согласия -> форма -> профиль."""
    page.goto(f"{base_url}/login")
    # Обязательное согласие 152-ФЗ (чекбокс по умолчанию не отмечен)
    page.locator("input[type=checkbox]").first.check()
    page.locator("#login").fill(login)
    page.locator("#password").fill(password)
    page.get_by_role("button", name="Войти", exact=True).click()
    page.wait_for_url("**/profile", timeout=15000)


@pytest.mark.regress
@pytest.mark.ui
@pytest.mark.positive
def test_cookie_banner_appears_and_accepts(page, base_url):
    page.goto(f"{base_url}/login")
    banner = page.get_by_text("технически необходимые cookie", exact=False).first
    assert banner.is_visible(), "Cookie-баннер (152-ФЗ) должен появиться при первом визите"

    page.get_by_role("button", name="Согласен").click()
    banner.wait_for(state="hidden", timeout=3000)
    assert page.evaluate("localStorage.getItem('cookie_consent')") == "accepted"


@pytest.mark.regress
@pytest.mark.ui
@pytest.mark.positive
def test_oauth_buttons_disabled_until_consent(page, base_url):
    page.goto(f"{base_url}/login")
    oauth = page.get_by_role("button", name="Войти через Twitch")
    assert oauth.is_disabled(), "OAuth-кнопки должны быть заблокированы до согласия"

    page.locator("input[type=checkbox]").first.check()
    assert not oauth.is_disabled(), "После галочки OAuth-кнопки разблокируются"


@pytest.mark.regress
@pytest.mark.ui
@pytest.mark.positive
def test_theme_toggle_dark_light(page, base_url):
    login_via_ui(page, base_url, "Streamer", "Streamer")

    # Тёмная тема по умолчанию
    assert page.evaluate("document.documentElement.classList.contains('dark')") is True

    page.get_by_role("button", name="Переключить тему").click()
    assert page.evaluate("document.documentElement.classList.contains('dark')") is False
    assert page.evaluate("localStorage.getItem('theme')") == "light"

    page.get_by_role("button", name="Переключить тему").click()
    assert page.evaluate("document.documentElement.classList.contains('dark')") is True


@pytest.mark.regress
@pytest.mark.ui
@pytest.mark.positive
def test_workshop_drag_and_resize_persist(page, base_url):
    login_via_ui(page, base_url, "Streamer", "Streamer")
    page.goto(f"{base_url}/workshop")

    # Включаем режим редактирования
    page.get_by_role("button", name="✏️ Редактирование").click()
    page.locator(".dock-handle").first.wait_for(timeout=15000)

    api = ApiClient.login(base_url, "Streamer", "Streamer")
    before = api.get("/api/workshop/layout").json()["layout"]["unified_chat"]

    # Перетаскивание за handle
    handle = page.locator(".dock-handle").first
    box = handle.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(box["x"] + 250, box["y"] + 180, steps=25)
    page.mouse.up()
    page.wait_for_timeout(1200)  # debounce сохранения (600мс) + запас

    after = api.get("/api/workshop/layout").json()["layout"]["unified_chat"]
    assert (after["x"], after["y"]) != (before["x"], before["y"]), (
        "Позиция модуля должна измениться после перетаскивания"
    )

    # Изменение размера за маркер в углу
    item = page.locator(".react-grid-item").first
    ibox = item.bounding_box()
    page.mouse.move(ibox["x"] + ibox["width"] - 4, ibox["y"] + ibox["height"] - 4)
    page.mouse.down()
    page.mouse.move(ibox["x"] + ibox["width"] + 120, ibox["y"] + ibox["height"] + 120, steps=20)
    page.mouse.up()
    page.wait_for_timeout(1200)

    resized = api.get("/api/workshop/layout").json()["layout"]["unified_chat"]
    assert (resized["w"], resized["h"]) != (before["w"], before["h"]), (
        "Размер модуля должен измениться после ресайза"
    )

    # F5 — раскладка сохранена на бэкенде
    page.reload()
    page.locator(".dock-handle").first.wait_for(timeout=15000)
    persisted = api.get("/api/workshop/layout").json()["layout"]["unified_chat"]
    assert (persisted["x"], persisted["y"], persisted["w"], persisted["h"]) == (
        resized["x"],
        resized["y"],
        resized["w"],
        resized["h"],
    ), "Раскладка должна сохраняться после перезагрузки страницы"
