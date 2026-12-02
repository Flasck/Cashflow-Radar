import asyncio
import logging

import aio_pika
from aio_pika.exceptions import AMQPException
from sqlalchemy import DateTime, insert, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.membership import Membership
from app.models.notification import Notification
from contracts.events import QUEUE_NAME, OperationEvent

logger = logging.getLogger("uvicorn.error")
_connection = None
_channel = None
_lock = asyncio.Lock()


async def commit_with_notification(
    session: AsyncSession, event: OperationEvent
) -> None:
    recipients = (
        select(
            Membership.user_id,
            Membership.company_id,
            literal(event.id),
            literal(event.notification_text()),
            literal(event.occurred_at, DateTime(timezone=True)),
        )
        .where(
            Membership.company_id == event.company_id,
            Membership.user_id != event.actor_id,
        )
        .with_for_update(read=True, key_share=True)
    )
    added = await session.scalars(
        insert(Notification)
        .from_select(
            ["user_id", "company_id", "event_id", "message", "occurred_at"], recipients
        )
        .returning(Notification.user_id)
    )
    event.recipient_ids = list(added)
    await session.commit()
    await publish_event(event)


async def publish_event(event: OperationEvent) -> None:
    global _connection, _channel

    url = get_settings().rabbitmq_url
    if not url:
        return

    try:
        async with asyncio.timeout(5):
            async with _lock:
                if _connection is None or _connection.is_closed:
                    _connection = await aio_pika.connect_robust(url, timeout=3)
                    _channel = None
                if _channel is None or _channel.is_closed:
                    _channel = await _connection.channel(publisher_confirms=True)
                    await _channel.declare_queue(QUEUE_NAME, durable=True)

                await _channel.default_exchange.publish(
                    aio_pika.Message(
                        event.model_dump_json().encode(),
                        content_type="application/json",
                        message_id=event.id,
                        delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                    ),
                    routing_key=QUEUE_NAME,
                    mandatory=True,
                    timeout=3,
                )
        logger.info(
            "Event published: id=%s type=%s company=%s",
            event.id,
            event.type,
            event.company_id,
        )
    except (AMQPException, OSError, TimeoutError):
        logger.warning("Event not published: id=%s type=%s", event.id, event.type)


async def close_events() -> None:
    global _connection, _channel

    if _connection is not None:
        await _connection.close()
    _connection = None
    _channel = None
