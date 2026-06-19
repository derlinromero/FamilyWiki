from sqlalchemy import CheckConstraint, Column, ForeignKey, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class BranchDraftRelationship(Base):
    __tablename__ = "branch_draft_relationships"

    id = Column(Integer, primary_key=True, index=True)
    branch_link_id = Column(Integer, ForeignKey("branch_links.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_type = Column(String, nullable=False)
    parent_draft_person_id = Column(Integer, ForeignKey("branch_draft_persons.id", ondelete="CASCADE"), nullable=True)
    child_draft_person_id = Column(Integer, ForeignKey("branch_draft_persons.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "branch_link_id",
            "parent_type",
            "parent_draft_person_id",
            "child_draft_person_id",
            name="uq_branch_draft_relationships_branch_parent_child",
        ),
        CheckConstraint(
            "parent_type IN ('branch_root', 'draft_person')",
            name="ck_branch_draft_relationships_parent_type",
        ),
    )

    branch_link = relationship("BranchLink", back_populates="draft_relationships")
    parent_draft_person = relationship("BranchDraftPerson", foreign_keys=[parent_draft_person_id])
    child_draft_person = relationship("BranchDraftPerson", foreign_keys=[child_draft_person_id])
