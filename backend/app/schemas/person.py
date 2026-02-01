from pydantic import BaseModel
from datetime import datetime
from typing import Optional, List

class PersonCreate(BaseModel):
    """Datos para crear una persona"""
    name: str
    gender: Optional[str] = None # 'male', 'female', 'other'
    parent_id: Optional[int] = None # ID del padre/madre (UN SOLO PADRE)
    children_ids: Optional[List[int]] = [] # IDs de los hijos (opcional)

class PersonUpdate(BaseModel):
    """Datos para actualizar una persona"""
    name: Optional[str] = None
    gender: Optional[str]= None
    parent_id: Optional[int] # UN SOLO PADRE
    children_ids: Optional[List[int]] = None # Si se envía, reemplaza los hijos

class PersonResponse(BaseModel):
    """Respuesta con información de la persona"""
    id: int
    tree_id: int
    name: str
    gender: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

class PersonWithRelationships(PersonResponse):
    """Persona con sus relacicones (padre e hijos)"""
    parent_id: Optional[int] = None # ID del padre (None si es raíz)
    children_ids: List[int] = [] # IDs de los hijos

    class Config:
        from_attributes = True