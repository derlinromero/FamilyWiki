from pydantic import BaseModel
from datetime import datetime
from typing import List
from app.schemas.tree import TreeResponse
from app.schemas.person import PersonWithRelationships

class SharedTreeResponse(BaseModel):
    """Árbol compartido con todas sus personas"""
    tree: TreeResponse
    persons: List[PersonWithRelationships]

    class Config:
        from_attributes = True