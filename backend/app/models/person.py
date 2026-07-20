from sqlalchemy import Column, Date, Integer, String, TIMESTAMP, ForeignKey, CheckConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base

class Person(Base):
    __tablename__ = "persons"

    id = Column(Integer, primary_key=True, index=True)
    tree_id = Column(Integer, ForeignKey("trees.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    gender = Column(String, nullable=True)
    birth_date = Column(Date, nullable=True)
    photo_url = Column(String, nullable=True)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        CheckConstraint("gender IN ('male', 'female', 'other')", name='ck_gender'),
    )

    # Relaciones
    tree = relationship(
        "Tree",
        back_populates="persons",
        foreign_keys=[tree_id]
        )
    
    parent_relationships = relationship(
        "Relationship",
        foreign_keys="Relationship.child_id",
        back_populates="child",
        cascade="all, delete-orphan"
    )
    
    child_relationships = relationship(
        "Relationship",
        foreign_keys="Relationship.parent_id",
        back_populates="parent",
        cascade="all, delete-orphan"
    )
