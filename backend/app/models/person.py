from sqlalchemy import Column, Integer, String, TIMESTAMP, ForeignKey, CheckConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base

class Person(Base):
    __tablename__ = "persons"

    id = Column(Integer, primary_key=True, index=True)
    tree_id = Column(Integer, ForeignKey("trees.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    gender = Column(String, nullable=True)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        CheckConstraint("gender IN ('male', 'female', 'other', 'null')", name='ck_gender'),
    )

    # Relaciones
    tree = relationship(
        "Tree",
        back_populates="persons"
        )
    
    relationships_as_person = relationship(
        "Relationship",
        foreign_keys="Relationship.persons_id",
        back_populates="person",
        cascade="all, delete-orphan"
    )
    
    relationships_as_related = relationship(
        "Relationship",
        foreign_keys="Relationship.related_person_id",
        back_populates="related_person",
        cascade="all, delete-orphan"
    )