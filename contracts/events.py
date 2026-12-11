from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field

QUEUE_NAME = "cashflow.notifications"


class OperationEvent(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    occurred_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    type: Literal[
        "transaction.created",
        "transaction.updated",
        "transaction.deleted",
        "import.completed",
    ]
    company_id: int
    actor_id: int
    transaction_id: int | None = None
    amount: str | None = None
    direction: Literal["inflow", "outflow"] | None = None
    imported_count: int | None = None
