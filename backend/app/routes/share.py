from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
from app.models.tree import Tree
from app.models.person import Person
from app.models.relationship import Relationship
from app.schemas.share import SharedTreeResponse
from app.schemas.tree import TreeResponse
from app.schemas.person import PersonWithRelationships

router = APIRouter(prefix="/share", tags=["Share"])

@router.get("/{share_token}", response_model=SharedTreeResponse)
def get_shared_tree(
    share_token: str,
    db: Session = Depends(get_db)
):
    """
    Obtener un árbol compartido usando el share_token.

    NO requiere autenticación.
    Cualquiera con el token puede ver el arbol completo.
    """

    # Buscar árbol por share_token
    tree = db.query(Tree).filter(
        Tree.share_token == share_token
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado"
        )
    
    # Obtener todas las peronas del árbol
    persons = db.query(Person).filter(
        Person.tree_id == tree.id
    ).all()

    # Construir lista de persoans con relaciones
    persons_with_relationships = []
    for person in persons:
        # Obtener padre
        parent = db.query(Relationship.parent_id).filter(
            Relationship.child_id == person.id
        ).first()
        parent_id = parent[0] if parent else None

        # Obtener hijos
        children = db.query(Relationship.child_id).filter(
            Relationship.parent_id == person.id
        ).all()
        children_ids = [c[0] for c in children]

        persons_with_relationships.append({
            "id": person.id,
            "tree_id": person.tree_id,
            "name": person.name,
            "gender": person.gender,
            "created_at": person.created_at,
            "parent_id": parent_id,
            "children_ids": children_ids,
        })

    return {
        "tree": tree,
        "persons": persons_with_relationships
    }