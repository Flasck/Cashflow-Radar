import asyncio
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.crud.companies import create_company_with_owner
from app.dates import get_current_moscow_date
from app.db.connection import get_engine, get_sessionmaker
from app.models import Category, Company, Membership, Transaction, User
from app.security import hash_password, verify_password

OWNER_EMAIL = "owner.demo@example.com"
TREASURER_EMAIL = "treasurer.demo@example.com"
DEMO_PASSWORD = "DemoRadar2026!"
COMPANY_NAME = "Демо ЛР4 · CashFlow Radar"
RESERVE_COMPANY_NAME = "Демо · Резерв"


async def find_owned_company(
    session: AsyncSession, user_id: int, name: str
) -> Company | None:
    return await session.scalar(
        select(Company)
        .join(Membership)
        .where(
            Company.name == name,
            Membership.user_id == user_id,
            Membership.role == "owner",
        )
        .order_by(Company.id)
        .limit(1)
    )


async def seed_demo(session: AsyncSession) -> tuple[int, int]:
    await session.execute(
        select(func.pg_advisory_xact_lock(func.hashtext("cashflow-radar/seed-demo")))
    )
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
        company = await find_owned_company(session, owner.id, COMPANY_NAME)
        membership = (
            await session.get(Membership, (treasurer.id, company.id))
            if company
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
                "Demo accounts or company were changed. No demo data was written."
            )
    else:
        owner, company = await create_shared_demo(session)

    today = get_current_moscow_date()
    operation_dates = await session.execute(
        select(
            func.min(Transaction.operation_date), func.max(Transaction.operation_date)
        ).where(
            Transaction.company_id == company.id, Transaction.operation_date <= today
        )
    )
    first_operation, last_operation = operation_dates.one()
    if first_operation is None or first_operation > today - timedelta(days=29):
        session.add(
            Transaction(
                company_id=company.id,
                operation_date=today - timedelta(days=35),
                amount=Decimal("32000.00"),
                direction="inflow",
                purpose="Демо: аванс за поставку",
            )
        )
    if last_operation is None or last_operation < max(
        today.replace(day=1), today - timedelta(days=6)
    ):
        session.add(
            Transaction(
                company_id=company.id,
                operation_date=today,
                amount=Decimal("45000.00"),
                direction="inflow",
                purpose="Демо: оплата от клиента",
            )
        )

    reserve = await find_owned_company(session, owner.id, RESERVE_COMPANY_NAME)
    if reserve is None:
        reserve, _ = await create_company_with_owner(
            session, RESERVE_COMPANY_NAME, None, owner.id
        )
        session.add(
            Transaction(
                company_id=reserve.id,
                operation_date=today,
                amount=Decimal("50000.00"),
                direction="inflow",
                purpose="Демо: пополнение резерва",
            )
        )

    return company.id, reserve.id


async def create_shared_demo(session: AsyncSession) -> tuple[User, Company]:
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
    session.add_all([owner, treasurer])
    await session.flush()
    company, _ = await create_company_with_owner(session, COMPANY_NAME, None, owner.id)
    session.add(
        Membership(user_id=treasurer.id, company_id=company.id, role="treasurer")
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
    return owner, company


async def main() -> None:
    try:
        async with get_sessionmaker()() as session, session.begin():
            company_id, reserve_id = await seed_demo(session)
        print(
            f"Shared demo journal: http://localhost:3000/companies/{company_id}/transactions"
        )
        print(f"Owner-only demo company: http://localhost:3000/companies/{reserve_id}")
        print(f"Owner: {OWNER_EMAIL}; treasurer: {TREASURER_EMAIL}")
    finally:
        await get_engine().dispose()


if __name__ == "__main__":
    asyncio.run(main())
