from datetime import datetime

from sqlalchemy import DateTime, ForeignKeyConstraint, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.connection import Base


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int]
    company_id: Mapped[int]
    event_id: Mapped[str] = mapped_column(String(36))
    message: Mapped[str] = mapped_column(String(255))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id", "company_id"],
            ["memberships.user_id", "memberships.company_id"],
            ondelete="CASCADE",
        ),
        Index("ix_notifications_user_id_id", "user_id", "id"),
        Index("ux_notifications_user_id_event_id", "user_id", "event_id", unique=True),
        Index("ix_notifications_company_id_user_id", "company_id", "user_id"),
    )
