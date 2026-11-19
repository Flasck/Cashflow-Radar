"""Idempotent local demo setup, run by Compose after migrations."""

import asyncio
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dates import get_current_moscow_date
from app.db.connection import get_engine, get_sessionmaker
from app.models import Category, Company, Membership, Transaction, User
from app.security import hash_password, verify_password

OWNER_EMAIL = "owner.demo@example.com"
TREASURER_EMAIL = "treasurer.demo@example.com"
DEMO_PASSWORD = "DemoRadar2026!"
COMPANY_NAME = "Демо ЛР4 · CashFlow Radar"


async def seed_demo(session: AsyncSession) -> tuple[int, bool]:
    users = (
        await session.scalars(
            select(User).where(User.email.in_([OWNER_EMAIL, TREASURER_EMAIL]))
        )
    ).all()
    if users:
        by_email = {user.email: user for user in users}
        if len(by_email) != 2:
            raise ValueError(
                "Demo email already exists; existing accounts left unchanged."
            )
        owner = by_email[OWNER_EMAIL]
        treasurer = by_email[TREASURER_EMAIL]
        company = await session.scalar(
            select(Company)
            .join(Membership)
            .where(
                Company.name == COMPANY_NAME,
                Membership.user_id == owner.id,
                Membership.role == "owner",
            )
        )
        membership = (
            await session.get(Membership, (treasurer.id, company.id))
            if company is not None
            else None
        )
        if (
            company is None
            or membership is None
            or membership.role != "treasurer"
            or not all(
                user.email_verified
                and verify_password(DEMO_PASSWORD, user.password_hash)
                for user in users
            )
        ):
            raise ValueError(
                "Demo accounts/company were changed or emails are occupied; "
                "nothing reset. Restore access manually or use other accounts."
            )
        return company.id, False

    owner = User(
        full_name="Демо · Владелец",
        email=OWNER_EMAIL,
        password_hash=hash_password(DEMO_PASSWORD),
        email_verified=True,
    )
    treasurer = User(
        full_name="Демо · Казначей",
        email=TREASURER_EMAIL,
        password_hash=hash_password(DEMO_PASSWORD),
        email_verified=True,
    )
    company = Company(name=COMPANY_NAME)
    session.add_all([owner, treasurer, company])
    await session.flush()
    session.add_all(
        [
            Membership(user_id=owner.id, company_id=company.id, role="owner"),
            Membership(user_id=treasurer.id, company_id=company.id, role="treasurer"),
        ]
    )
    sales = Category(company_id=company.id, name="Демо · Оплата клиентов")
    expenses = Category(company_id=company.id, name="Демо · Расходы")
    session.add_all([sales, expenses])
    await session.flush()
    today = get_current_moscow_date()
    for days_ago, amount, direction, category_id, purpose in [
        (3, "80000.00", "inflow", sales.id, "Демо: оплата от клиента"),
        (2, "12000.00", "outflow", expenses.id, "Демо: закупка материалов"),
        (1, "45000.00", "inflow", sales.id, "Демо: оплата услуг"),
        (0, "8000.00", "outflow", expenses.id, "Демо: транспортные расходы"),
    ]:
        session.add(
            Transaction(
                company_id=company.id,
                operation_date=max(
                    today.replace(day=1), today - timedelta(days=days_ago)
                ),
                amount=Decimal(amount),
                direction=direction,
                category_id=category_id,
                purpose=purpose,
            )
        )
    await session.flush()
    return company.id, True


async def main() -> None:
    try:
        async with get_sessionmaker()() as session, session.begin():
            company_id, created = await seed_demo(session)
        print(
            f"Demo {'created' if created else 'already exists, unchanged'}. Company ID: {company_id}"
        )
        print(f"Owner: {OWNER_EMAIL}; treasurer: {TREASURER_EMAIL}")
        print("Local demo only. Password: see README.md")
    finally:
        await get_engine().dispose()


if __name__ == "__main__":
    asyncio.run(main())
