from sqlalchemy import Boolean, CheckConstraint, Column, Date, ForeignKey, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class BranchDraftPerson(Base):
    __tablename__ = "branch_draft_persons"

    id = Column(Integer, primary_key=True, index=True)
    branch_link_id = Column(Integer, ForeignKey("branch_links.id", ondelete="CASCADE"), nullable=False, index=True)
    local_key = Column(String, nullable=False)
    name = Column(String, nullable=False)
    gender = Column(String, nullable=True)
    birth_date = Column(Date, nullable=True)
    photo_url = Column(String, nullable=True)
    photo_unavailable = Column(Boolean, nullable=False, server_default="0")
    created_at = Column(TIMESTAMP, server_default=func.now())
    updated_at = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("branch_link_id", "local_key", name="uq_branch_draft_persons_branch_link_local_key"),
        CheckConstraint("gender IN ('male', 'female')", name="ck_branch_draft_persons_gender"),
    )

    branch_link = relationship("BranchLink", back_populates="draft_persons")
