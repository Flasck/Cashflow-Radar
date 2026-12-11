# CashFlow Radar

Распределённое веб-приложение для учёта корпоративных денежных потоков (Corporate Cash Flow), анализа операций и краткосрочного прогнозирования чистого денежного потока (NetCF). Выполнено в рамках лабораторных работ № 1–5 по курсу «Технологии сетевого программирования» (Самарский университет).

## Архитектура и стек

Система состоит из шести сервисов, разворачиваемых через Docker Compose:

| Сервис | Технологии | Назначение | Порт |
|---|---|---|---|
| `frontend` | Next.js 15, React 19, TypeScript | Веб-интерфейс (SSR + клиентские формы, графики, центр уведомлений, проксирование `/api/*`) | `127.0.0.1:3000` |
| `api` | FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic, PyJWT, Argon2 | REST API, JWT/cookie-аутентификация + CSRF, управление компаниями и ролями, операции, категории, аналитика, импорт CSV/XLSX | `8000` (внутренний) |
| `postgres` | PostgreSQL 16 (`asyncpg`) | Реляционное хранение данных (8 таблиц, 4 миграции Alembic) | `5432` (внутренний) |
| `forecast` | gRPC, Protocol Buffers (`contracts/forecast.proto`) | Синхронный расчётный микросервис прогнозирования NetCF (`mean-7d-1.0.0`, горизонт 7 или 30 дней) | `50051` (внутренний) |
| `rabbitmq` | RabbitMQ 4.2 (`aio-pika`) | Асинхронная очередь событий (`cashflow.notifications`) при изменении операций и импорте | `5672` (внутренний) |
| `notifications` | FastAPI WebSocket, `aio-pika`, `httpx` | Подписка на RabbitMQ, проверка прав через API и доставка уведомлений в реальном времени (`/ws/notifications`) | `127.0.0.1:8001` |

## Быстрый запуск (Docker Compose)

1. Создайте локальный файл переменных окружения из шаблона:

```powershell
Copy-Item .env.example .env
```

2. Соберите и запустите все сервисы одной командой:

```powershell
docker compose up -d --build
```

При старте контейнер `api` автоматически применяет миграции Alembic (`alembic upgrade head`) и наполняет базу демонстрационными данными (`python -m app.db.seed_demo`).

3. Откройте приложение в браузере: `http://localhost:3000`.

### Демонстрационные учётные записи

Создаются автоматически при первом запуске на пустой базе данных:

- **Владелец (`owner`):** `owner.demo@example.com` / `DemoRadar2026!`
- **Казначей (`treasurer`):** `treasurer.demo@example.com` / `DemoRadar2026!`

Остановка контейнеров с сохранением данных PostgreSQL и RabbitMQ:

```powershell
docker compose down
```

## Структура репозитория

- `backend/` — FastAPI-приложение (`app/models`, `app/schemas`, `app/crud`, `app/api`, `app/events.py`, `app/forecasting.py`, `app/importing.py`, миграции `migrations/`).
- `contracts/` — общий контракт gRPC (`forecast.proto` + сгенерированные Python-модули) и JSON-схема событий RabbitMQ (`events.py`).
- `forecast_service/` — gRPC-сервер прогнозирования NetCF.
- `notification_service/` — потребитель RabbitMQ и WebSocket-сервер уведомлений.
- `frontend/` — клиентское приложение Next.js 15 App Router.
- `compose.yaml` — оркестрация всех шести контейнеров и томов (`database`, `messages`).

## Ветки по лабораторным работам

- `main` — актуальная итоговая версия (ЛР1–5).
- `lab2` — REST API, валидация Pydantic, JWT-аутентификация.
- `lab3` — веб-интерфейс Next.js, мультикомпанейская схема БД, импорт CSV/XLSX и gRPC-сервис прогнозирования.
- `lab4` — асинхронные события через RabbitMQ и WebSocket-уведомления.
- `lab5` — единая контейнеризация Docker Compose, автосидирование демоданных и центр уведомлений с историей в PostgreSQL.
