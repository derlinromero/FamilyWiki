"""phase3 gender constraints and admin child flow

Revision ID: 007_phase3_admin_children
Revises: 006_v2_genealogy_model
Create Date: 2026-07-20
"""

from alembic import op
import sqlalchemy as sa


revision = "007_phase3_admin_children"
down_revision = "006_v2_genealogy_model"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE persons SET gender = 'male' WHERE gender IS NULL OR gender NOT IN ('male', 'female')")
    op.execute("UPDATE branch_draft_persons SET gender = 'male' WHERE gender IS NULL OR gender NOT IN ('male', 'female')")

    with op.batch_alter_table("persons") as batch_op:
        batch_op.drop_constraint("ck_gender", type_="check")
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=False)
        batch_op.create_check_constraint("ck_gender", "gender IN ('male', 'female')")

    with op.batch_alter_table("branch_draft_persons") as batch_op:
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=False)
        batch_op.create_check_constraint("ck_branch_draft_persons_gender", "gender IN ('male', 'female')")


def downgrade() -> None:
    with op.batch_alter_table("branch_draft_persons") as batch_op:
        batch_op.drop_constraint("ck_branch_draft_persons_gender", type_="check")
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=True)

    with op.batch_alter_table("persons") as batch_op:
        batch_op.drop_constraint("ck_gender", type_="check")
        batch_op.alter_column("gender", existing_type=sa.String(), nullable=True)
        batch_op.create_check_constraint("ck_gender", "gender IN ('male', 'female', 'other')")
