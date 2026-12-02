import sqlalchemy as sa
from alembic import op

revision = "0004_notifications"
down_revision = "0003_unique_pending_invitations"


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("company_id", sa.Integer(), nullable=False),
        sa.Column("event_id", sa.String(36), nullable=False),
        sa.Column("message", sa.String(255), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id", "company_id"],
            ["memberships.user_id", "memberships.company_id"],
            ondelete="CASCADE",
        ),
    )
    op.create_index("ix_notifications_user_id_id", "notifications", ["user_id", "id"])
    op.create_index(
        "ux_notifications_user_id_event_id",
        "notifications",
        ["user_id", "event_id"],
        unique=True,
    )
    op.create_index(
        "ix_notifications_company_id_user_id",
        "notifications",
        ["company_id", "user_id"],
    )


def downgrade() -> None:
    op.drop_table("notifications")
