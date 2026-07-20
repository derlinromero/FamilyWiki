from pydantic import BaseModel
from datetime import date, datetime
from typing import Optional, List

class PersonCreate(BaseModel):
    """Datos para crear una persona"""
    name: str
    gender: Optional[str] = None # 'male', 'female', 'other'
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None
    progenitor_ids: Optional[List[int]] = None
    parent_id: Optional[int] = None # Compatibilidad transitoria
    children_ids: Optional[List[int]] = [] # IDs de los hijos (opcional)

class PersonUpdate(BaseModel):
    """Datos para actualizar una persona"""
    name: Optional[str] = None
    gender: Optional[str]= None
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
    gender: Optional[str] = None
    birth_date: Optional[date] = None
    photo_url: Optional[str] = None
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
