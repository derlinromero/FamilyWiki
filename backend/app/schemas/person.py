from pydantic import BaseModel, Field
from datetime import date, datetime
from typing import Literal, Optional, List
from app.schemas.tree import DescendantGenerationResponse

Gender = Literal["male", "female"]

class PersonCreate(BaseModel):
    """Datos para crear una persona"""
    name: str
    gender: Gender
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None
    progenitor_ids: Optional[List[int]] = None
    parent_id: Optional[int] = None # Compatibilidad transitoria
    children_ids: Optional[List[int]] = [] # IDs de los hijos (opcional)

class PersonUpdate(BaseModel):
    """Datos para actualizar una persona"""
    name: Optional[str] = None
    gender: Optional[Gender] = None
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None
    progenitor_ids: Optional[List[int]] = None
    parent_id: Optional[int] = None # Compatibilidad transitoria
    children_ids: Optional[List[int]] = None # Si se envía, reemplaza los hijos

class PersonResponse(BaseModel):
    """Respuesta con información de la persona"""
    id: int
    tree_id: int
    name: str
    gender: Gender
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None
    descendants_total: Optional[int] = None
    descendants_by_generation: List[DescendantGenerationResponse] = Field(default_factory=list)
    created_at: datetime

    class Config:
        from_attributes = True

class PersonWithRelationships(PersonResponse):
    """Persona con sus relacicones (padre e hijos)"""
    progenitor_ids: List[int] = []
    parent_id: Optional[int] = None # Compatibilidad transitoria
    children_ids: List[int] = [] # IDs de los hijos

    class Config:
        from_attributes = True


class ChildPersonInput(BaseModel):
    """Datos mínimos para crear un hijo desde una persona base."""
    name: str
    gender: Gender
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None


class InlineSecondParentInput(BaseModel):
    """Datos mínimos para crear un segundo progenitor auxiliar dentro del flujo transaccional."""
    name: str
    gender: Gender
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None


class AddChildRequest(BaseModel):
    child: ChildPersonInput
    second_parent_mode: Literal["none", "existing", "create"] = "none"
    second_parent_existing_id: Optional[int] = None
    second_parent: Optional[InlineSecondParentInput] = None


class AddChildResponse(BaseModel):
    child: PersonWithRelationships
    second_parent: Optional[PersonWithRelationships] = None
