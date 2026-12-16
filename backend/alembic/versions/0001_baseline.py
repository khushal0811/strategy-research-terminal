"""Baseline schema.

This revision is deliberately idempotent. Production already has these tables,
created earlier by create_all() plus a handful of ad-hoc ALTER statements, so a
fresh database gets everything built here and an existing one is brought up to the
same shape without losing data. After this revision, every schema change is a new
migration file.

Revision ID: 0001
Revises:
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _columns(inspector, table):
    return {c["name"] for c in inspector.get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = set(insp.get_table_names())

    if "users" not in tables:
        op.create_table(
            "users",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("email", sa.String(255), nullable=True, unique=True),
            sa.Column("name", sa.String(255), nullable=True),
            sa.Column("avatar_url", sa.String(512), nullable=True),
            sa.Column("provider", sa.String(32), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("is_active", sa.Boolean, nullable=True),
            sa.Column("commission_model", sa.String(20), nullable=True),
            sa.Column("commission_value", sa.Float, nullable=True),
            sa.Column("slippage_bps", sa.Float, nullable=True),
        )
    else:
        # Older databases: add what is missing and relax the old password-auth columns.
        have = _columns(insp, "users")
        for name, type_ in (
            ("name", sa.String(255)),
            ("avatar_url", sa.String(512)),
            ("provider", sa.String(32)),
        ):
            if name not in have:
                op.add_column("users", sa.Column(name, type_, nullable=True))
        for legacy in ("password", "username", "email"):
            if legacy in have:
                op.alter_column("users", legacy, nullable=True)

    if "backtest_runs" not in tables:
        op.create_table(
            "backtest_runs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("user_id", postgresql.UUID(as_uuid=True),
                      sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("symbols", postgresql.ARRAY(sa.String), nullable=False),
            sa.Column("strategy_type", sa.String(100), nullable=False),
            sa.Column("strategy_params", sa.JSON, nullable=False),
            sa.Column("start_date", sa.Date, nullable=False),
            sa.Column("end_date", sa.Date, nullable=False),
            sa.Column("interval", sa.String(10), nullable=False),
            sa.Column("initial_capital", sa.Float, nullable=False),
            sa.Column("position_sizing", sa.String(20), nullable=False),
            sa.Column("risk_per_trade", sa.Float, nullable=True),
            sa.Column("benchmark_symbol", sa.String(20), nullable=True),
            sa.Column("status", sa.String(20), nullable=True),
            sa.Column("total_return", sa.Float, nullable=True),
            sa.Column("price_return", sa.Float, nullable=True),
            sa.Column("cagr", sa.Float, nullable=True),
            sa.Column("sharpe_ratio", sa.Float, nullable=True),
            sa.Column("max_drawdown", sa.Float, nullable=True),
            sa.Column("volatility", sa.Float, nullable=True),
            sa.Column("win_rate", sa.Float, nullable=True),
            sa.Column("total_trades", sa.Integer, nullable=True),
            sa.Column("final_value", sa.Float, nullable=True),
            sa.Column("dividend_income", sa.Float, nullable=True),
            sa.Column("benchmark_return", sa.Float, nullable=True),
            sa.Column("alpha", sa.Float, nullable=True),
            sa.Column("equity_curve", sa.JSON, nullable=True),
            sa.Column("trades", sa.JSON, nullable=True),
            sa.Column("ai_report", sa.Text, nullable=True),
        )
    else:
        have = _columns(insp, "backtest_runs")
        if "trades" not in have:
            op.add_column("backtest_runs", sa.Column("trades", sa.JSON, nullable=True))


def downgrade() -> None:
    op.drop_table("backtest_runs")
    op.drop_table("users")
