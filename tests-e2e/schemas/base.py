"""Базовые Pydantic-схемы и хелперы валидации ответов.

Единая точка для валидации HTTP-ответов:
  - строгий контроль статуса (без 500-х);
  - валидация JSON по Pydantic-схеме с понятным выводом расхождений.
"""
from __future__ import annotations

from typing import Any, Dict, Generic, List, Literal, Optional, TypeVar, Union

from pydantic import BaseModel, ConfigDict, ValidationError

T = TypeVar("T")


class BaseModelStrict(BaseModel):
    """Строгая модель: лишние поля в ответе -> ошибка (ловит регрессии контракта)."""

    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------------------
# Общие модели
# ---------------------------------------------------------------------------

class HealthResponse(BaseModelStrict):
    ok: Literal[True]
    service: str
    ts: int


class OkResponse(BaseModelStrict):
    ok: bool


class SuccessStatusResponse(BaseModelStrict):
    """Ручки, возвращающие `{ "ok": true }` без тела."""

    ok: Literal[True]


class PaginatedResponse(BaseModelStrict, Generic[T]):
    items: List[T]
    total: int
    page: int
    pageSize: int


# ---------------------------------------------------------------------------
# Ошибки
# ---------------------------------------------------------------------------

class ErrorResponse(BaseModel):
    """Гибкая модель ошибки. Бэкенд использует два формата:

    1) auth-ручки:      `{ ok: false, error: { code, message, ... } }`
    2) глобальный хэндлер: `{ error: message, code, ...payload, requestId }`
    """

    model_config = ConfigDict(extra="allow")

    ok: Optional[bool] = None
    error: Optional[Union[str, Dict[str, Any]]] = None
    code: Optional[str] = None
    message: Optional[str] = None
    requestId: Optional[str] = None


# ---------------------------------------------------------------------------
# Хелперы валидации
# ---------------------------------------------------------------------------

def _format_validation_error(exc: ValidationError) -> str:
    lines = ["Валидация ответа по Pydantic-схеме не прошла:"]
    for err in exc.errors():
        loc = ".".join(str(x) for x in err["loc"]) or "<root>"
        lines.append(f"  - поле '{loc}': {err['msg']} (type={err['type']})")
    return "\n".join(lines)


def assert_response(response, expected_status: int = 200, schema: Optional[type] = None):
    """Проверяет HTTP-статус, отсутствие 500-й ошибки и валидирует JSON по схеме."""
    assert response.status_code == expected_status, (
        f"Ожидался статус {expected_status}, получен {response.status_code}.\n"
        f"Тело ответа: {response.text[:800]}"
    )
    assert response.status_code < 500, (
        f"Получена серверная ошибка {response.status_code}!\n"
        f"Тело ответа: {response.text[:800]}"
    )
    if schema is not None:
        try:
            data = response.json()
        except ValueError as exc:  # noqa: B904
            raise AssertionError(f"Ответ не является JSON: {response.text[:500]}") from exc
        try:
            schema.model_validate(data)
        except ValidationError as exc:
            raise AssertionError(_format_validation_error(exc)) from exc
    return response


def extract_error_code(data: dict) -> Optional[str]:
    """Извлекает код ошибки из любого из двух форматов ответа."""
    if isinstance(data.get("error"), dict):
        return data["error"].get("code")
    return data.get("code")


def assert_error(response, expected_status: int, code: Optional[str] = None):
    """Проверяет негативный ответ: статус 4xx (не 500) и, опционально, код ошибки."""
    assert response.status_code == expected_status, (
        f"Ожидался статус {expected_status}, получен {response.status_code}.\n"
        f"Тело ответа: {response.text[:800]}"
    )
    assert 400 <= response.status_code < 500, (
        f"Ожидалась клиентская ошибка (4xx), получен {response.status_code}.\n"
        f"Тело ответа: {response.text[:800]}"
    )
    if code is not None:
        try:
            data = response.json()
        except ValueError:
            data = {}
        actual = extract_error_code(data)
        assert actual == code, f"Ожидался код ошибки '{code}', получен '{actual}'"
    return response
