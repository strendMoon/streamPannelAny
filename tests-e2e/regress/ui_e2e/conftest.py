"""Фикстуры Playwright (браузер + страница) — только для UI-тестов."""
import pytest
from playwright.sync_api import Browser, Page, sync_playwright


@pytest.fixture(scope="session")
def browser() -> Browser:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        yield b
        b.close()


@pytest.fixture
def page(browser: Browser) -> Page:
    context = browser.new_context()
    pg = context.new_page()
    yield pg
    context.close()
