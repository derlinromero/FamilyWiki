from sqlalchemy import Column, Integer, ForeignKey, UniqueConstraint, TIMESTAMP
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base

class Relationship(Base):
    __tablename__ = "relationships"

    id = Column(Integer, primary_key=True, index=True)
    tree_id = Column(Integer, ForeignKey("trees.id", ondelete="CASCADE"), nullable=False)
    child_id = Column(Integer, ForeignKey("persons.id", ondelete="CASCADE"), nullable=False)
    parent_id = Column(Integer, ForeignKey("persons.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        UniqueConstraint('child_id', 'parent_id', name='unique_child_parent'),
    )

    # Relaciones
    tree = relationship(
        "Tree",
        back_populates="relationships"
        )
    
    child = relationship(
        "Person",
        foreign_keys=[child_id],
        back_populates="parent_relationships"
        )
    
    parent = relationship(
        "Person",
        foreign_keys=[parent_id],
        back_populates="child_relationships"
        )