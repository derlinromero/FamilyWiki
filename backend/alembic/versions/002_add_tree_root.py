"""Add root person to trees

Revision ID: 002
Revises: 001
Create Date: 2026-06-18 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('trees', sa.Column('root_person_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        'fk_trees_root_person_id_persons',
        'trees',
        'persons',
        ['root_person_id'],
        ['id'],
        ondelete='SET NULL'
    )


def downgrade() -> None:
    op.drop_constraint('fk_trees_root_person_id_persons', 'trees', type_='foreignkey')
    op.drop_column('trees', 'root_person_id')
