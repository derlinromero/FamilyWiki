from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
from app.models.tree import Tree
from app.models.person import Person
from app.schemas.share import SharedTreeResponse
from app.services.genealogy import build_genealogy_maps, serialize_person_with_relationships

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

    parents_by_child, children_by_parent = build_genealogy_maps(tree.id, db)
    persons_with_relationships = [
        serialize_person_with_relationships(person, parents_by_child, children_by_parent)
        for person in persons
    ]

    return {
        "tree": tree,
        "persons": persons_with_relationships
    }
