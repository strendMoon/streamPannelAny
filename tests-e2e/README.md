# tests-e2e — автотесты StreamPanel

End-to-end автотесты веб-приложения (API + Socket.io + UI) на **Python / Pytest / Playwright /
Requests / python-socketio / Pydantic v2**.

Стенд: `http://localhost:8080` (API `/api`, Swagger `/api/docs`, Socket.io `/socket.io`).

## Структура

```
tests-e2e/
├── pytest.ini                  # маркеры, логирование, pythonpath
├── requirements.txt
├── .env.test.example           # -> скопировать в .env.test
├── conftest.py                 # фикстуры: admin/streamer/anon, create_user
├── helpers/
│   ├── api_client.py           # ApiClient (логирование, Bearer, login)
│   └── socket.py               # подключение к Socket.io
├── schemas/                    # Pydantic-контракты ответов
│   ├── base.py                 # BaseModelStrict, PaginatedResponse, assert_response
│   ├── auth_schema.py
│   ├── profile_schema.py
│   ├── admin_schema.py
│   └── chat_schema.py
├── smoke/                      # быстрые проверки работоспособности
└── regress/
    ├── auth/            auth_negative/
    ├── profile_obs/     profile_obs_negative/
    ├── admin/           admin_negative/
    ├── chat_ws/         chat_ws_negative/
    └── ui_e2e/                  # Playwright
```

Соглашение: `<feature>/` — позитивные тесты, `<feature>_negative/` — негативные.
Каждый тест помечается `@pytest.mark.smoke|regress` + `@pytest.mark.positive|negative`.

## Установка

```bash
cd tests-e2e
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium          # для UI-тестов
cp .env.test.example .env.test       # при необходимости поменяйте BASE_URL/пароли
```

## Запуск

```bash
# Smoke (быстрые критические проверки)
pytest smoke/ -m smoke

# Полный регресс
pytest regress/

# Только позитивные / только негативные
pytest regress/ -m positive
pytest regress/ -m negative

# Одна фича (напр. admin)
pytest regress/admin regress/admin_negative -m admin

# HTML-отчёт
pytest regress/ --html=reports/report.html --self-contained-html

# Без UI-тестов (быстрее)
pytest regress/ --ignore=regress/ui_e2e
```

## Как добавить тест на новую ручку за 3 минуты

1. **Схема** — добавь Pydantic-модель ответа в `schemas/<feature>_schema.py`:

```python
# schemas/myfeature_schema.py
from .base import BaseModelStrict

class MyFeatureResponse(BaseModelStrict):
    ok: bool
    data: dict
```

2. **Позитивный тест** — `regress/myfeature/test_myfeature_positive.py`:

```python
import pytest
from schemas.myfeature_schema import MyFeatureResponse
from schemas.base import assert_response

@pytest.mark.regress
@pytest.mark.myfeature
@pytest.mark.positive
def test_myfeature_ok(streamer_client):
    resp = streamer_client.get("/api/myfeature")
    assert_response(resp, 200, MyFeatureResponse)
```

3. **Негативный тест** — `regress/myfeature_negative/test_myfeature_negative.py`:

```python
import pytest
from schemas.base import assert_error

@pytest.mark.regress
@pytest.mark.myfeature
@pytest.mark.negative
def test_myfeature_without_auth_401(anon_client):
    resp = anon_client.get("/api/myfeature")
    assert_error(resp, 401, "UNAUTHORIZED")
```

4. Зарегистрируй маркер `myfeature` в `pytest.ini` (секция `markers`).

### Ключевые соглашения

- `assert_response(response, status, schema)` — проверяет статус, отсутствие 500-й
  ошибки и валидирует JSON по схеме с понятным выводом расхождений.
- `assert_error(response, status, code=None)` — для негативных тестов (4xx, без 500-х).
- Фикстуры: `admin_client` (SUPERADMIN), `streamer_client` (USER), `anon_client`,
  `create_user` (временный пользователь с авто-удалением).
- `ApiClient.login(base_url, login, password)` — вход и авторизация клиента.
- Для Socket.io: `connect_stream_socket(base_url, token=..., obs_token=...)` +
  `wait_for_event(received, "chat.send_result")`.
- Не завязывайся на порядок тестов: используй `create_user` для изоляции.
