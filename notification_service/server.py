import asyncio
import logging
import os
from contextlib import asynccontextmanager
from dataclasses import dataclass

import aio_pika
import httpx
from aio_pika.abc import AbstractIncomingMessage
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from contracts.events import QUEUE_NAME, OperationEvent

logger = logging.getLogger("uvicorn.error")


@dataclass
class Client:
    user_id: int
    company_id: int | None
    headers: dict[str, str]


async def check_company_access(
    api: httpx.AsyncClient, headers: dict[str, str], company_id: int
) -> None:
    company = await api.get(f"/api/companies/{company_id}", headers=headers)
    company.raise_for_status()


async def identify(
    api: httpx.AsyncClient, headers: dict[str, str], company_id: int | None
) -> int:
    user = await api.get("/api/auth/me", headers=headers)
    user.raise_for_status()
    if company_id is not None:
        await check_company_access(api, headers, company_id)
    return user.json()["id"]


async def disconnect(app: FastAPI, socket: WebSocket, code: int) -> None:
    app.state.clients.pop(socket, None)
    try:
        await socket.close(code=code)
    except (OSError, RuntimeError, WebSocketDisconnect):
        pass


async def deliver(app: FastAPI, event: OperationEvent) -> None:
    notification = {
        "id": event.id,
        "type": event.type,
        "company_id": event.company_id,
        "transaction_id": event.transaction_id,
        "occurred_at": event.occurred_at.isoformat(),
        "message": event.notification_text(),
    }
    recipients = set(event.recipient_ids or [])
    delivered = 0
    for socket, client in list(app.state.clients.items()):
        if client.user_id == event.actor_id or client.company_id not in (
            None,
            event.company_id,
        ):
            continue

        try:
            if client.company_id is None:
                if client.user_id not in recipients:
                    continue
                response = await app.state.api.get(
                    f"/api/notifications/events/{event.id}", headers=client.headers
                )
                if response.status_code == 404:
                    continue
                response.raise_for_status()
                payload = response.json()
            else:
                await check_company_access(
                    app.state.api, client.headers, client.company_id
                )
                payload = notification
        except httpx.HTTPError:
            await disconnect(app, socket, 1013)
            continue

        try:
            async with asyncio.timeout(3):
                await socket.send_json(payload)
            delivered += 1
        except (TimeoutError, OSError, RuntimeError, WebSocketDisconnect):
            await disconnect(app, socket, 1013)

    logger.info(
        "Event processed: id=%s type=%s clients=%s", event.id, event.type, delivered
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.clients = {}

    async with httpx.AsyncClient(
        base_url=os.getenv("RADAR_API_URL", "http://localhost:8000"),
        timeout=3,
        trust_env=False,
    ) as api:
        app.state.api = api

        connection = await aio_pika.connect_robust(
            os.environ["RADAR_RABBITMQ_URL"], timeout=5
        )

        async with connection:
            channel = await connection.channel()
            await channel.set_qos(prefetch_count=1)
            queue = await channel.declare_queue(QUEUE_NAME, durable=True)

            async def consume(message: AbstractIncomingMessage):
                async with message.process(requeue=False):
                    try:
                        event = OperationEvent.model_validate_json(message.body)
                    except ValidationError:
                        logger.warning("Invalid event discarded")
                        return
                    await deliver(app, event)

            consumer = await queue.consume(consume)
            try:
                yield
            finally:
                await queue.cancel(consumer)
                for socket in list(app.state.clients):
                    await disconnect(app, socket, 1001)


app = FastAPI(title="CashFlow Radar Notifications", lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.websocket("/ws/notifications")
@app.websocket("/ws/companies/{company_id}")
async def notifications(socket: WebSocket, company_id: int | None = None):
    allowed_origins = os.getenv("RADAR_ALLOWED_ORIGINS", "http://localhost:3000").split(
        ","
    )
    origin = socket.headers.get("origin")
    if origin not in [value.strip() for value in allowed_origins]:
        await socket.close(code=1008)
        return

    token = socket.cookies.get("access_token")
    if not token:
        await socket.close(code=1008)
        return

    headers = {"Cookie": f"access_token={token}"}
    try:
        user_id = await identify(socket.app.state.api, headers, company_id)
    except httpx.HTTPError:
        await socket.close(code=1013)
        return

    await socket.accept()
    socket.app.state.clients[socket] = Client(user_id, company_id, headers)
    logger.info("Client connected: user=%s company=%s", user_id, company_id)

    try:
        while True:
            await socket.receive_text()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        socket.app.state.clients.pop(socket, None)
