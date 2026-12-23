"""Keep the fold count and train-to-test ratio on optimization runs.

The windows are derived from these two numbers, but only the resulting day counts were
stored, so a saved run could not reproduce its windows exactly. Both columns are nullable:
runs saved before this keep their day counts and fall back to an approximate ratio.

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if "optimization_runs" not in insp.get_table_names():
        return
    have = {c["name"] for c in insp.get_columns("optimization_runs")}
    if "fold_count" not in have:
        op.add_column("optimization_runs", sa.Column("fold_count", sa.Integer, nullable=True))
    if "train_test_ratio" not in have:
        op.add_column("optimization_runs", sa.Column("train_test_ratio", sa.Float, nullable=True))


def downgrade() -> None:
    op.drop_column("optimization_runs", "train_test_ratio")
    op.drop_column("optimization_runs", "fold_count")
