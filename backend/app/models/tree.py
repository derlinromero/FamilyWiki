from sqlalchemy import Column, Integer, String, TIMESTAMP, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base

class Tree(Base):
    __tablename__ = "trees"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    share_token = Column(String, unique=True, nullable=False, index=True)
    public_theme = Column(String, nullable=False, default="amber")
    root_person_id = Column(
        Integer,
        ForeignKey("persons.id", ondelete="SET NULL", use_alter=True, name="fk_trees_root_person_id_persons"),
        nullable=True
    )
    founder_person_1_id = Column(
        Integer,
        ForeignKey("persons.id", ondelete="SET NULL", use_alter=True, name="fk_trees_founder_person_1_id_persons"),
        nullable=True
    )
    founder_person_2_id = Column(
        Integer,
        ForeignKey("persons.id", ondelete="SET NULL", use_alter=True, name="fk_trees_founder_person_2_id_persons"),
        nullable=True
    )
    created_at = Column(TIMESTAMP, server_default=func.now())
    updated_at = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    # Relaciones
    owner = relationship(
        "User",
        back_populates="trees"
        )
    
    persons = relationship(
        "Person",
        back_populates="tree",
        cascade="all, delete-orphan",
        foreign_keys="Person.tree_id"

        )
    relationships = relationship(
        "Relationship",
        back_populates="tree",
        cascade="all, delete-orphan"
        )
    branch_links = relationship(
        "BranchLink",
        back_populates="tree",
        cascade="all, delete-orphan"
    )

    root_person = relationship(
        "Person",
        foreign_keys=[root_person_id],
        post_update=True
    )
    founder_person_1 = relationship(
        "Person",
        foreign_keys=[founder_person_1_id],
        post_update=True
    )
    founder_person_2 = relationship(
        "Person",
        foreign_keys=[founder_person_2_id],
        post_update=True
    )
