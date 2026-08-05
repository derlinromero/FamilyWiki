"""remove needs_fix branch status

Revision ID: 005
Revises: 004
Create Date: 2026-07-04
"""

from alembic import op
import sqlalchemy as sa


revision = "005"
down_revision = "004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_branch_links_status", "branch_links", type_="check")
    op.create_check_constraint(
        "ck_branch_links_status",
        "branch_links",
        "status IN ('draft', 'published', 'locked')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_branch_links_status", "branch_links", type_="check")
    op.create_check_constraint(
        "ck_branch_links_status",
        "branch_links",
        "status IN ('draft', 'published', 'locked', 'needs_fix')",
    )
