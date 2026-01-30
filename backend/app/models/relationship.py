from sqlalchemy import Column, Integer, String, TIMESTAMP, ForeignKey, CheckConstraint, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base

class Relationship(Base):
    __tablename__ = "relationships"

    id = Column(Integer, primary_key=True, index=True)
    tree_id = Column(Integer, ForeignKey("trees.id", ondelete="CASCADE"), nullable=False)
    persons_id = Column(Integer, ForeignKey("persons.id", ondelete="CASCADE"), nullable=False)
    related_person_id = Column(Integer, ForeignKey("persons.id", ondelete="CASCADE"), nullable=False)
    relationship_type = Column(String, nullable=False)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        CheckConstraint("relationship_type IN ('parent', 'child', 'partner')", name='ck_relationship_type'),
        UniqueConstraint('persons_id', 'related_person_id', 'relationship_type', name='unique_relationship'),
    )

    # Relaciones
    tree = relationship(
        "Tree",
        back_populates="relationships"
        )
    
    person = relationship(
        "Person",
        foreign_keys=[persons_id],
        back_populates="relationships_as_person"
        )
    
    related_person = relationship(
        "Person",
        foreign_keys=[related_person_id],
        back_populates="relationships_as_related"
        )