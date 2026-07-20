"""v2 genealogy model

Revision ID: 006_v2_genealogy_model
Revises: 005
Create Date: 2026-07-19
"""

from alembic import op
import sqlalchemy as sa


revision = "006_v2_genealogy_model"
down_revision = "005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trees", sa.Column("founder_person_1_id", sa.Integer(), nullable=True))
    op.add_column("trees", sa.Column("founder_person_2_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_trees_founder_person_1_id_persons",
        "trees",
        "persons",
        ["founder_person_1_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_trees_founder_person_2_id_persons",
        "trees",
        "persons",
        ["founder_person_2_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("persons", sa.Column("birth_date", sa.Date(), nullable=True))
    op.add_column("persons", sa.Column("photo_url", sa.String(), nullable=True))

    op.add_column("branch_draft_persons", sa.Column("gender", sa.String(), nullable=True))
    op.add_column("branch_draft_persons", sa.Column("birth_date", sa.Date(), nullable=True))
    op.add_column("branch_draft_persons", sa.Column("photo_url", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("branch_draft_persons", "photo_url")
    op.drop_column("branch_draft_persons", "birth_date")
    op.drop_column("branch_draft_persons", "gender")

    op.drop_column("persons", "photo_url")
    op.drop_column("persons", "birth_date")

    op.drop_constraint("fk_trees_founder_person_2_id_persons", "trees", type_="foreignkey")
    op.drop_constraint("fk_trees_founder_person_1_id_persons", "trees", type_="foreignkey")
    op.drop_column("trees", "founder_person_2_id")
    op.drop_column("trees", "founder_person_1_id")
