"""Обёртка над `requests` с логированием запросов/ответов и Bearer-авторизацией."""
from __future__ import annotations

import logging
from typing import Any, Dict, Optional

import requests

logger = logging.getLogger("e2e.api")


class ApiClient:
    def __init__(
        self,
        base_url: str,
        access_token: Optional[str] = None,
        session: Optional[requests.Session] = None,
        timeout: int = 30,
    ):
        self.base_url = base_url.rstrip("/")
        self.access_token = access_token
        self.session = session or requests.Session()
        self.timeout = timeout

    # -- низкоуровневый запрос -------------------------------------------------
    def _request(self, method: str, path: str, **kwargs) -> requests.Response:
        url = f"{self.base_url}{path}"
        kwargs.setdefault("timeout", self.timeout)
        headers: Dict[str, str] = {"Accept": "application/json"}
        if self.access_token:
            headers["Authorization"] = f"Bearer {self.access_token}"
        # Content-Type ставим только при наличии тела — иначе Fastify вернёт
        # 400 FST_ERR_CTP_EMPTY_JSON_BODY на POST/PUT/DELETE без тела.
        if "json" in kwargs or "data" in kwargs:
            headers["Content-Type"] = "application/json"
        response = self.session.request(method, url, headers=headers, **kwargs)
        # Логирование запроса/ответа (тело обрезается, чтобы не раздувать лог)
        body = kwargs.get("json") or kwargs.get("data")
        logger.info("%s %s -> %s", method, url, response.status_code)
        logger.debug("  request body: %s", _truncate(body))
        logger.debug("  response body: %s", _truncate(response.text))
        return response

    def get(self, path: str, **kwargs) -> requests.Response:
        return self._request("GET", path, **kwargs)

    def post(self, path: str, **kwargs) -> requests.Response:
        return self._request("POST", path, **kwargs)

    def put(self, path: str, **kwargs) -> requests.Response:
        return self._request("PUT", path, **kwargs)

    def patch(self, path: str, **kwargs) -> requests.Response:
        return self._request("PATCH", path, **kwargs)

    def delete(self, path: str, **kwargs) -> requests.Response:
        return self._request("DELETE", path, **kwargs)

    # -- авторизация -----------------------------------------------------------
    @classmethod
    def login(cls, base_url: str, login: str, password: str, timeout: int = 30) -> "ApiClient":
        client = cls(base_url, timeout=timeout)
        resp = client.post("/api/auth/login", json={"login": login, "password": password})
        if resp.status_code != 200:
            raise RuntimeError(
                f"Не удалось войти как '{login}': {resp.status_code} {resp.text[:300]}"
            )
        data: Dict[str, Any] = resp.json()["data"]
        client.access_token = data["accessToken"]
        return client


def _truncate(value: Any, limit: int = 1000) -> str:
    text = str(value)
    return text if len(text) <= limit else text[:limit] + f"... ({len(text)} символов)"
