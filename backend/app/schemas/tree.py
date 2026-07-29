from pydantic import BaseModel, Field
from datetime import datetime
from typing import Literal

TreePublicTheme = Literal["amber", "sky", "teal", "rose", "violet", "terracotta", "slate"]

class DescendantGenerationResponse(BaseModel):
    generation: int
    count: int


class TreeCreate(BaseModel):
    """Datos para crear un árbol"""
    name: str
    public_theme: TreePublicTheme = "amber"

class TreeUpdate(BaseModel):
    """Datos para actualizar un árbol"""
    name: str | None = None
    public_theme: TreePublicTheme | None = None

class TreeResponse(BaseModel):
    """Respuesta con información del árbol"""
    id: int
    user_id: int
    name: str
    share_token: str
    public_theme: TreePublicTheme = "amber"
    root_person_id: int | None = None
    founder_person_1_id: int | None = None
    founder_person_2_id: int | None = None
    descendants_total: int = 0
    descendants_by_generation: list[DescendantGenerationResponse] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class TreeListResponse(BaseModel):
    """Respuesta resumida para listar árboles (sin share_token por seguridad)"""
    id: int
    name: str
    public_theme: TreePublicTheme = "amber"
    root_person_id: int | None = None
    founder_person_1_id: int | None = None
    founder_person_2_id: int | None = None
    descendants_total: int = 0
    descendants_by_generation: list[DescendantGenerationResponse] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TreeRootUpdate(BaseModel):
    """Datos para definir la raíz del árbol"""
    root_person_id: int


class TreeFoundersUpdate(BaseModel):
    """Datos para definir los fundadores del árbol"""
    founder_person_1_id: int | None = None
    founder_person_2_id: int | None = None


class TreeBranchSummary(BaseModel):
    class BranchLinkSummary(BaseModel):
        id: int
        token: str
        status: str
        published_at: datetime | None = None
        locked_at: datetime | None = None

    """Resumen de una rama principal del árbol"""
    person_id: int
    name: str
    descendants_total: int
    branch_link: BranchLinkSummary | None = None
