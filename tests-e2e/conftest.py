"""Общие фикстуры: базовый API-клиент, аутентифицированные клиенты, фабрика юзеров."""
from __future__ import annotations

import logging
import os
import uuid
from pathlib import Path

import pytest
from dotenv import load_dotenv

from helpers.api_client import ApiClient

BASE_DIR = Path(__file__).resolve().parent

# Загружаем переменные стенда (tests-e2e/.env.test; фолбэк — .env в корне монорепозитория)
load_dotenv(BASE_DIR / ".env.test", override=False)
load_dotenv(BASE_DIR.parent / ".env", override=False)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("e2e")


def _env(key: str, default: str | None = None) -> str | None:
    return os.getenv(key, default)


@pytest.fixture(scope="session")
def base_url() -> str:
    return (_env("BASE_URL", "http://localhost:8080") or "http://localhost:8080").rstrip("/")


@pytest.fixture(scope="session")
def api_client(base_url: str) -> ApiClient:
    """Анонимный клиент (без токена)."""
    return ApiClient(base_url)


@pytest.fixture(scope="session")
def anon_client(base_url: str) -> ApiClient:
    return ApiClient(base_url)


@pytest.fixture(scope="session")
def admin_client(base_url: str) -> ApiClient:
    """Аутентифицированный клиент SUPERADMIN (seed: Admin/Admin)."""
    return ApiClient.login(base_url, _env("ADMIN_LOGIN", "Admin"), _env("ADMIN_PASSWORD", "Admin"))


@pytest.fixture(scope="session")
def streamer_client(base_url: str) -> ApiClient:
    """Аутентифицированный клиент USER (seed: Streamer/Streamer)."""
    return ApiClient.login(
        base_url, _env("STREAMER_LOGIN", "Streamer"), _env("STREAMER_PASSWORD", "Streamer")
    )


@pytest.fixture
def create_user(admin_client: ApiClient, base_url: str):
    """Фабрика временных пользователей для изоляции тестов.

    Возвращает dict: {id, login, nickname, password, access_token, client}.
    После теста пользователи удаляются через админский API.
    """
    created_ids: list[str] = []

    def _create(login: str | None = None, nickname: str | None = None, password: str = "Test!12345"):
        suffix = uuid.uuid4().hex[:8]
        login = login or f"tester_{suffix}"
        nickname = nickname or f"Tester {suffix}"
        resp = admin_client.post(
            "/api/auth/register",
            json={"login": login, "nickname": nickname, "password": password, "acceptPrivacy": True},
        )
        assert resp.status_code == 201, f"Не удалось создать тестового пользователя: {resp.status_code} {resp.text[:300]}"
        data = resp.json()["data"]
        user_id = data["user"]["id"]
        created_ids.append(user_id)
        return {
            "id": user_id,
            "login": login,
            "nickname": nickname,
            "password": password,
            "access_token": data["accessToken"],
            "client": ApiClient(base_url, data["accessToken"]),
        }

    yield _create

    # teardown: удаляем временных пользователей
    for uid in created_ids:
        try:
            admin_client.delete(f"/api/admin/users/{uid}")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Не удалось удалить тестового пользователя %s: %s", uid, exc)
