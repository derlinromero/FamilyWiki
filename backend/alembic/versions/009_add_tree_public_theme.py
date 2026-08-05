"""Add tree public theme

Revision ID: 009_add_tree_public_theme
Revises: 008_photo_unavailable
Create Date: 2026-07-29 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = '009_add_tree_public_theme'
down_revision = '008_photo_unavailable'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'trees',
        sa.Column('public_theme', sa.String(), nullable=False, server_default='amber'),
    )


def downgrade() -> None:
    op.drop_column('trees', 'public_theme')
