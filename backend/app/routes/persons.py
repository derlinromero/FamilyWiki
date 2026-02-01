from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from database import get_db
from app.utils.auth import get_current_user
from app.models.user import User
from app.models.tree import Tree
from app.models.person import Person
from app.models.relationship import Relationship
from app.schemas.person import PersonCreate, PersonUpdate, PersonResponse, PersonWithRelationships

router = APIRouter(prefix="/trees/{tree_id}/persons", tags=["Persons"])

def verify_tree_owner(tree_id: int, user_id: int, db: Session):
    """Verificca que el árbol exista y pertenezca al usuario"""
    tree = db.query(Tree).filter(
        Tree.id == tree_id,
        Tree.user_id == user_id
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado o no tienes permiso"
        )
    return tree

@router.get("", response_model=List[PersonWithRelationships])
def get_tree_persons(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Obtener todas las personas de un árbol con sus relaciones.
    """

    verify_tree_owner(tree_id, current_user.id, db) # type: ignore

    persons = db.query(Person).filter(
        Person.tree_id == tree_id
    ).all()

    # Agregar relaciones a cada persona
    result = []
    for person in persons:
        # Obtener padre (persona donde esta persona es "child")
        parent = db.query(Relationship.parent_id).filter(
            Relationship.child_id == person.id
        ).first()
        parent_id = parent[0] if parent else None

        # Obtener hijos (personas que tienen a esta persona como padre)
        children = db.query(Relationship.child_id).filter(
            Relationship.parent_id == person.id
        ).all()
        children_ids = [c[0] for c in children]

        result.append({
            "id": person.id,
            "tree_id": person.tree_id,
            "name": person.name,
            "gender": person.gender,
            "created_at": person.created_at,
            "parent_id": parent_id,
            "children_ids": children_ids,
        })

    return result

@router.post("", response_model=PersonResponse, status_code=status.HTTP_201_CREATED)
def create_person(
    tree_id: int,
    person_data: PersonCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Crear una nueva persona en el árbol.

    1. Verifica que el árbol pertenezaca al usuario
    2. Crea la persona
    
    - parent_id: ID del padre/madre (opcional, None = raíz)
    - children_ids: IDs de los hijos (opcional)
    """

    verify_tree_owner(tree_id, current_user.id, db) # type: ignore

    # Crear persona
    new_person = Person(
        tree_id = tree_id,
        name = person_data.name,
        gender = person_data.gender
    )
    db.add(new_person)
    db.commit()
    db.refresh(new_person)

    # Crear relaciones con padres si se proporionaron
    if person_data.parent_id:
        # Verificar que el padre exista en el mismo árbol
        parent = db.query(Person).filter(
            Person.id == person_data.parent_id,
            Person.tree_id == tree_id
            ).first()

        if not parent:
            # Si un padre no existe, eliminar la persona creada y lanzar error
            db.delete(new_person)
            db.commit
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Padre con ID {person_data.parent_id} no encontrado"
            )
            
        db.add(Relationship(
            tree_id = tree_id,
            child_id = new_person.id,
            parent_id = person_data.parent_id
        ))

        db.commit()

    # Crear relaciones con los hijos si se proporcionaron
    if person_data.children_ids:
        for child_id in person_data.children_ids:
            child = db.query(Person).filter(
                Person.id == child_id,
                Person.tree_id == tree_id
            ).first()

            if not child:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Hijo con ID {child_id} no encontrado"
                )
            
            # Verificar que el hijo no tenga ya un padre
            existing_parent = db.query(Relationship).filter(
                Relationship.child_id == child_id
            ).first()

            if existing_parent:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"El hijo con ID {child_id} ya tiene padre"
                )
            
            db.add(Relationship(
                tree_id = tree_id,
                child_id = child_id,
                parent_id = new_person.id
            ))
        db.commit()

    return new_person

@router.put("/{person_id}", response_model=PersonResponse)
def update_person(
    tree_id: int,
    person_id: int,
    person_data: PersonUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualizar una persona.
    
    - Si se envía parent_id, REEMPLAZA el padre actual
    - Si parent_id es None en el JSON, no modifica el padre
    - Si children_ids se envía, reemplaza los hijos actuales
    """
    verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    
    person = db.query(Person).filter(
        Person.id == person_id,
        Person.tree_id == tree_id
    ).first()
    
    if not person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Persona no encontrada"
        )
    
    # Actualizar campos básicos si se proporcionan
    if person_data.name is not None:
        person.name = person_data.name # type: ignore
    if person_data.gender is not None:
        person.gender = person_data.gender # type: ignore
    
    # Actualizar relaciones si se proporcionaron parent_ids
    if person_data.parent_id is not None:
        # Eliminar todas las relaciones "child" actuales
        db.query(Relationship).filter(
            Relationship.child_id == person_id
        ).delete()
        
        # Agregar nuevo padre si parent_id > 0
        if person_data.parent_id > 0:
            parent = db.query(Person).filter(
                Person.id == person_data.parent_id,
                Person.tree_id == tree_id
            ).first()
            
            if not parent:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Padre con ID {person_data.parent_id} no encontrado"
                )
            
            db.add(Relationship(
                tree_id = tree_id,
                child_id = person_id,
                parent_id = person_data.parent_id
            ))

    # Actualizar hijos si se proporionaron
    if person_data.children_ids is not None:
        # Eliminar relaciones de hijos actuales
        db.query(Relationship).filter(
            Relationship.parent_id == person_id
        ).delete()

        # Agregar nuevos hijos
        for child_id in person_data.children_ids:
            child = db.query(Person).filter(
                Person.id == child_id,
                Person.tree_id == tree_id
            ).first()

            if not child:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Hijo con ID {child_id} no encontrado"
                )
            
            db.add(Relationship(
                tree_id = tree_id,
                child_id = child_id,
                parent_id = person_id
            ))
    
    db.commit()
    db.refresh(person)
    
    return person

@router.delete("/{person_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_person(
    tree_id: int,
    person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Eliminar una persona.
    Esto también eliminará todas sus relaciones (CASCADE).
    """
    verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    
    person = db.query(Person).filter(
        Person.id == person_id,
        Person.tree_id == tree_id
    ).first()
    
    if not person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Persona no encontrada"
        )
    
    db.delete(person)
    db.commit()
    
    return None