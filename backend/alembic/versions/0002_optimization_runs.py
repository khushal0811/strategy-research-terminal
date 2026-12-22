"""Walk-forward optimizer runs.

Adds optimization_runs. Guarded with an inspector so it is safe to run against a database
where the table was already created some other way.

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "optimization_runs" in insp.get_table_names():
        return

    op.create_table(
        "optimization_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("symbols", postgresql.ARRAY(sa.String), nullable=False),
        sa.Column("strategy_type", sa.String(100), nullable=False),
        sa.Column("grid", sa.JSON, nullable=False),
        sa.Column("strategy_params", sa.JSON, nullable=True),
        sa.Column("start_date", sa.Date, nullable=False),
        sa.Column("end_date", sa.Date, nullable=False),
        sa.Column("interval", sa.String(10), nullable=False),
        sa.Column("initial_capital", sa.Float, nullable=False),
        sa.Column("position_sizing", sa.String(20), nullable=False),
        sa.Column("position_size", sa.Float, nullable=True),
        sa.Column("risk_per_trade", sa.Float, nullable=True),
        sa.Column("benchmark_symbol", sa.String(20), nullable=True),
        sa.Column("train_days", sa.Integer, nullable=False),
        sa.Column("test_days", sa.Integer, nullable=False),
        sa.Column("objective", sa.String(50), nullable=False),
        sa.Column("anchored", sa.Boolean, nullable=False),
        sa.Column("embargo_days", sa.Integer, nullable=False),
        sa.Column("max_combos", sa.Integer, nullable=False),
        sa.Column("status", sa.String(20), nullable=True),
        sa.Column("summary", sa.JSON, nullable=True),
        sa.Column("folds", sa.JSON, nullable=True),
        sa.Column("warnings", sa.JSON, nullable=True),
    )
    op.create_index("ix_optimization_runs_user_id", "optimization_runs", ["user_id"])


def downgrade() -> None:
    op.drop_table("optimization_runs")
