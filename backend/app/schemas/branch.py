from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

Gender = Literal["male", "female"]


class BranchLinkResponse(BaseModel):
    id: int
    tree_id: int
    root_person_id: int
    root_person_name: str
    token: str
    status: str
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None = None
    locked_at: datetime | None = None


class BranchPublicRootPerson(BaseModel):
    id: int
    name: str
    gender: Gender
    birth_date: date | None = None
    photo_url: str | None = None


class BranchDraftPersonInput(BaseModel):
    local_key: str
    name: str
    gender: Gender | None = None
    birth_date: date | None = None
    photo_url: str | None = None
    photo_unavailable: bool = False


class BranchDraftRelationshipInput(BaseModel):
    parent_key: str | None = None
    child_key: str


class BranchDraftPayload(BaseModel):
    persons: list[BranchDraftPersonInput]
    relationships: list[BranchDraftRelationshipInput]


class BranchPreviewNode(BaseModel):
    local_key: str | None = None
    name: str
    children: list["BranchPreviewNode"]


class BranchPreviewResponse(BaseModel):
    root: BranchPreviewNode
    warnings: list[str]


class BranchPublicResponse(BaseModel):
    token: str
    status: str
    tree_name: str
    root_person: BranchPublicRootPerson
    draft: BranchDraftPayload
