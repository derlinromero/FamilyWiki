from datetime import datetime

from pydantic import BaseModel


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


class BranchPublicRootPerson(BaseModel):
    id: int
    name: str


class BranchPublicResponse(BaseModel):
    token: str
    status: str
    tree_name: str
    root_person: BranchPublicRootPerson
