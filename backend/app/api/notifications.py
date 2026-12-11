from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user, require_csrf
from app.db.connection import get_db
from app.errors import NotFoundError
from app.models.company import Company
from app.models.notification import Notification
from app.models.user import User

router = APIRouter(prefix="/notifications", tags=["notifications"])
CurrentUser = Annotated[User, Depends(get_current_user)]
Session = Annotated[AsyncSession, Depends(get_db)]
PAGE_SIZE = 30


class NotificationItem(BaseModel):
    id: int
    company_id: int
    company_name: str
    message: str
    occurred_at: datetime
    read_at: datetime | None


class NotificationList(BaseModel):
    items: list[NotificationItem]
    unread_by_company: dict[int, int]
    next_before: int | None


def item_query(user_id: int):
    return (
        select(
            Notification.id,
            Notification.company_id,
            Company.name.label("company_name"),
            Notification.message,
            Notification.occurred_at,
            Notification.read_at,
        )
        .join(Company, Notification.company_id == Company.id)
        .where(Notification.user_id == user_id)
    )


@router.get("", response_model=NotificationList)
async def list_notifications(
    user: CurrentUser,
    session: Session,
    before: Annotated[int | None, Query(gt=0)] = None,
) -> NotificationList:
    query = item_query(user.id).order_by(Notification.id.desc()).limit(PAGE_SIZE + 1)
    if before is not None:
        query = query.where(Notification.id < before)
    rows = (await session.execute(query)).mappings().all()
    items = [NotificationItem.model_validate(row) for row in rows[:PAGE_SIZE]]
    counts = await session.execute(
        select(Notification.company_id, func.count())
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        .group_by(Notification.company_id)
    )
    return NotificationList(
        items=items,
        unread_by_company={company_id: count for company_id, count in counts},
        next_before=items[-1].id if len(rows) > PAGE_SIZE else None,
    )


@router.get("/events/{event_id}", response_model=NotificationItem)
async def notification_for_event(
    event_id: UUID, user: CurrentUser, session: Session
) -> NotificationItem:
    row = (
        (
            await session.execute(
                item_query(user.id).where(Notification.event_id == str(event_id))
            )
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise NotFoundError("Уведомление не найдено")
    return NotificationItem.model_validate(row)


async def mark_read(
    user_id: int,
    session: AsyncSession,
    notification_id: int | None = None,
) -> dict[str, datetime]:
    query = update(Notification).where(
        Notification.user_id == user_id, Notification.read_at.is_(None)
    )
    if notification_id is not None:
        query = query.where(Notification.id == notification_id)
    read_at = datetime.now(UTC)
    await session.execute(query.values(read_at=read_at))
    await session.commit()
    return {"read_at": read_at}


@router.post("/read-all", dependencies=[Depends(require_csrf)])
async def read_all_notifications(
    user: CurrentUser, session: Session
) -> dict[str, datetime]:
    return await mark_read(user.id, session)


@router.post("/{notification_id}/read", dependencies=[Depends(require_csrf)])
async def read_notification(
    notification_id: int, user: CurrentUser, session: Session
) -> dict[str, datetime]:
    return await mark_read(user.id, session, notification_id)
