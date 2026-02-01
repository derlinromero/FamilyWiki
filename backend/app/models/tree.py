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
        cascade="all, delete-orphan"
        
        )
    relationships = relationship(
        "Relationship",
        back_populates="tree",
        cascade="all, delete-orphan"
        )