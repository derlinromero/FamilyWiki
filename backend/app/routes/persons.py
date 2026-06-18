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


def build_parent_map(tree_id: int, db: Session):
    relationships = db.query(Relationship.child_id, Relationship.parent_id).filter(
        Relationship.tree_id == tree_id
    ).all()
    return {child_id: parent_id for child_id, parent_id in relationships}


def validate_root_constraints(tree: Tree, parent_map: dict[int, int], person_ids: set[int]):
    if not tree.root_person_id:
        return

    if tree.root_person_id not in person_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La raíz configurada ya no existe en el árbol"
        )

    for person_id in person_ids:
        current_id = person_id
        visited = set()
        while current_id in parent_map:
            if current_id in visited:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="La operación genera un ciclo inválido en el árbol"
                )
            visited.add(current_id)
            current_id = parent_map[current_id]

        if current_id != tree.root_person_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "La operación dejaría personas fuera de la raíz del árbol. "
                    "Toda persona debe pertenecer al subárbol de la raíz."
                )
            )


def get_tree_person_or_404(tree_id: int, person_id: int, db: Session) -> Person:
    person = db.query(Person).filter(
        Person.id == person_id,
        Person.tree_id == tree_id
    ).first()

    if not person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Persona no encontrada"
        )

    return person


def collect_tree_person_ids(tree_id: int, db: Session) -> set[int]:
    return {
        person_id for (person_id,) in db.query(Person.id).filter(Person.tree_id == tree_id).all()
    }


def enforce_root_rules_after_mutation(tree: Tree, tree_id: int, db: Session):
    validate_root_constraints(
        tree,
        build_parent_map(tree_id, db),
        collect_tree_person_ids(tree_id, db)
    )


def assert_can_create_without_root_escape(tree: Tree, parent_id: int | None):
    if tree.root_person_id and parent_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Con una raíz definida, toda nueva persona debe crearse dentro de esa rama"
        )


def replace_parent_relationship(tree_id: int, person_id: int, parent_id: int, db: Session):
    parent = get_tree_person_or_404(tree_id, parent_id, db)
    db.add(Relationship(
        tree_id=tree_id,
        child_id=person_id,
        parent_id=parent.id
    ))


def replace_children_relationships(tree_id: int, person_id: int, child_ids: list[int], db: Session):
    db.query(Relationship).filter(
        Relationship.parent_id == person_id
    ).delete()

    for child_id in child_ids:
        get_tree_person_or_404(tree_id, child_id, db)

        if child_id != person_id:
            db.query(Relationship).filter(
                Relationship.child_id == child_id,
                Relationship.parent_id != person_id
            ).delete()

        db.add(Relationship(
            tree_id=tree_id,
            child_id=child_id,
            parent_id=person_id
        ))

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

    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore

    assert_can_create_without_root_escape(tree, person_data.parent_id)

    try:
        new_person = Person(
            tree_id=tree_id,
            name=person_data.name,
            gender=person_data.gender
        )
        db.add(new_person)
        db.flush()

        if person_data.parent_id:
            replace_parent_relationship(tree_id, new_person.id, person_data.parent_id, db)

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

                existing_parent = db.query(Relationship).filter(
                    Relationship.child_id == child_id
                ).first()

                if existing_parent:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"El hijo con ID {child_id} ya tiene padre"
                    )

                db.add(Relationship(
                    tree_id=tree_id,
                    child_id=child_id,
                    parent_id=new_person.id
                ))

        db.flush()
        enforce_root_rules_after_mutation(tree, tree_id, db)

        db.commit()
        db.refresh(new_person)
        return new_person
    except Exception:
        db.rollback()
        raise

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
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    
    person = get_tree_person_or_404(tree_id, person_id, db)

    if tree.root_person_id == person_id and person_data.parent_id not in (None, 0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La persona raíz no puede tener padre"
        )
    
    try:
        if person_data.name is not None:
            person.name = person_data.name # type: ignore
        if person_data.gender is not None:
            person.gender = person_data.gender # type: ignore

        if person_data.parent_id is not None:
            db.query(Relationship).filter(
                Relationship.child_id == person_id
            ).delete()

            if person_data.parent_id > 0:
                replace_parent_relationship(tree_id, person_id, person_data.parent_id, db)

        if person_data.children_ids is not None:
            replace_children_relationships(tree_id, person_id, person_data.children_ids, db)

        db.flush()
        enforce_root_rules_after_mutation(tree, tree_id, db)

        db.commit()
        db.refresh(person)
        return person
    except Exception:
        db.rollback()
        raise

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
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    
    person = get_tree_person_or_404(tree_id, person_id, db)

    if tree.root_person_id == person_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes eliminar la persona raíz mientras siga definida como raíz del árbol"
        )
    
    db.delete(person)
    db.commit()
    
    return None
