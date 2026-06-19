"""add branch links

Revision ID: 003
Revises: 002
Create Date: 2026-06-18
"""

from alembic import op
import sqlalchemy as sa


revision = "003"
down_revision = "002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "branch_links",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("tree_id", sa.Integer(), nullable=False),
        sa.Column("root_person_id", sa.Integer(), nullable=False),
        sa.Column("token", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.TIMESTAMP(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=True),
        sa.Column("updated_at", sa.TIMESTAMP(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=True),
        sa.Column("published_at", sa.TIMESTAMP(), nullable=True),
        sa.Column("locked_at", sa.TIMESTAMP(), nullable=True),
        sa.CheckConstraint(
            "status IN ('draft', 'published', 'locked', 'needs_fix')",
            name="ck_branch_links_status",
        ),
        sa.ForeignKeyConstraint(["root_person_id"], ["persons.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tree_id"], ["trees.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token"),
        sa.UniqueConstraint("tree_id", "root_person_id", name="uq_branch_links_tree_root_person"),
    )
    op.create_index(op.f("ix_branch_links_id"), "branch_links", ["id"], unique=False)
    op.create_index(op.f("ix_branch_links_root_person_id"), "branch_links", ["root_person_id"], unique=False)
    op.create_index(op.f("ix_branch_links_token"), "branch_links", ["token"], unique=True)
    op.create_index(op.f("ix_branch_links_tree_id"), "branch_links", ["tree_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_branch_links_tree_id"), table_name="branch_links")
    op.drop_index(op.f("ix_branch_links_token"), table_name="branch_links")
    op.drop_index(op.f("ix_branch_links_root_person_id"), table_name="branch_links")
    op.drop_index(op.f("ix_branch_links_id"), table_name="branch_links")
    op.drop_table("branch_links")
