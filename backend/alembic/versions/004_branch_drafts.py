"""add branch drafts

Revision ID: 004
Revises: 003
Create Date: 2026-06-18
"""

from alembic import op
import sqlalchemy as sa


revision = "004"
down_revision = "003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "branch_draft_persons",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("branch_link_id", sa.Integer(), nullable=False),
        sa.Column("local_key", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=True),
        sa.Column("updated_at", sa.TIMESTAMP(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=True),
        sa.ForeignKeyConstraint(["branch_link_id"], ["branch_links.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("branch_link_id", "local_key", name="uq_branch_draft_persons_branch_link_local_key"),
    )
    op.create_index(op.f("ix_branch_draft_persons_id"), "branch_draft_persons", ["id"], unique=False)
    op.create_index(op.f("ix_branch_draft_persons_branch_link_id"), "branch_draft_persons", ["branch_link_id"], unique=False)

    op.create_table(
        "branch_draft_relationships",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("branch_link_id", sa.Integer(), nullable=False),
        sa.Column("parent_type", sa.String(), nullable=False),
        sa.Column("parent_draft_person_id", sa.Integer(), nullable=True),
        sa.Column("child_draft_person_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=True),
        sa.CheckConstraint(
            "parent_type IN ('branch_root', 'draft_person')",
            name="ck_branch_draft_relationships_parent_type",
        ),
        sa.ForeignKeyConstraint(["branch_link_id"], ["branch_links.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["child_draft_person_id"], ["branch_draft_persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_draft_person_id"], ["branch_draft_persons.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "branch_link_id",
            "parent_type",
            "parent_draft_person_id",
            "child_draft_person_id",
            name="uq_branch_draft_relationships_branch_parent_child",
        ),
    )
    op.create_index(
        op.f("ix_branch_draft_relationships_id"),
        "branch_draft_relationships",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_branch_draft_relationships_branch_link_id"),
        "branch_draft_relationships",
        ["branch_link_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_branch_draft_relationships_branch_link_id"), table_name="branch_draft_relationships")
    op.drop_index(op.f("ix_branch_draft_relationships_id"), table_name="branch_draft_relationships")
    op.drop_table("branch_draft_relationships")
    op.drop_index(op.f("ix_branch_draft_persons_branch_link_id"), table_name="branch_draft_persons")
    op.drop_index(op.f("ix_branch_draft_persons_id"), table_name="branch_draft_persons")
    op.drop_table("branch_draft_persons")
