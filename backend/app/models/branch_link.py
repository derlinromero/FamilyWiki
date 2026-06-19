from sqlalchemy import CheckConstraint, Column, ForeignKey, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class BranchLink(Base):
    __tablename__ = "branch_links"

    id = Column(Integer, primary_key=True, index=True)
    tree_id = Column(Integer, ForeignKey("trees.id", ondelete="CASCADE"), nullable=False, index=True)
    root_person_id = Column(Integer, ForeignKey("persons.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String, nullable=False, unique=True, index=True)
    status = Column(String, nullable=False, server_default="draft")
    created_at = Column(TIMESTAMP, server_default=func.now())
    updated_at = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())
    published_at = Column(TIMESTAMP, nullable=True)
    locked_at = Column(TIMESTAMP, nullable=True)

    __table_args__ = (
        UniqueConstraint("tree_id", "root_person_id", name="uq_branch_links_tree_root_person"),
        CheckConstraint(
            "status IN ('draft', 'published', 'locked', 'needs_fix')",
            name="ck_branch_links_status",
        ),
    )

    tree = relationship("Tree", back_populates="branch_links")
    root_person = relationship("Person")
    draft_persons = relationship(
        "BranchDraftPerson",
        back_populates="branch_link",
        cascade="all, delete-orphan",
    )
    draft_relationships = relationship(
        "BranchDraftRelationship",
        back_populates="branch_link",
        cascade="all, delete-orphan",
    )
