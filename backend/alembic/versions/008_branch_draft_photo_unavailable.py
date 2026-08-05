"""add draft photo unavailable flag

Revision ID: 008_photo_unavailable
Revises: 007_phase3_admin_children
Create Date: 2026-07-25
"""

from alembic import op
import sqlalchemy as sa


revision = "008_photo_unavailable"
down_revision = "007_phase3_admin_children"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("branch_draft_persons") as batch_op:
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=True)
        batch_op.add_column(
            sa.Column("photo_unavailable", sa.Boolean(), server_default=sa.false(), nullable=False)
        )


def downgrade() -> None:
    with op.batch_alter_table("branch_draft_persons") as batch_op:
        batch_op.drop_column("photo_unavailable")
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=False)
