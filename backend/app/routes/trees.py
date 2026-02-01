from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime
import uuid

from database import get_db
from app.utils.auth import get_current_user
from app.models.user import User
from app.models.tree import Tree
from app.schemas.tree import TreeCreate, TreeUpdate, TreeResponse, TreeListResponse

router = APIRouter(prefix="/trees", tags=["Trees"])

@router.get("", response_model=List[TreeListResponse])
def get_user_trees(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Obtener todos los árboles del usuario autenticado.
    Requiere token JWT.
    """

    trees = db.query(Tree).filter(
        Tree.user_id == current_user.id
        ).all()
    return trees

@router.post("", response_model=TreeResponse, status_code=status.HTTP_201_CREATED)
def create_tree(
    tree_data: TreeCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Crear un nuevo árbol genealógico.

    1. Genera un UUID único para compartir
    2. Asocia el árbol al usuario autenticado
    3. Guarda en la BD
    """

    # Generar UUID único para compartir
    share_token = str(uuid.uuid4())

    new_tree = Tree(
        user_id = current_user.id,
        name = tree_data.name,
        share_token = share_token
    )

    db.add(new_tree)
    db.commit()
    db.refresh(new_tree)

    return new_tree

@router.get("/{tree_id}", response_model=TreeResponse)
def get_tree(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Obtener un árbol específico.
    Solo el dueño puede verlo.
    """

    tree = db.query(Tree).filter(
        Tree.id == tree_id,
        Tree.user_id == current_user.id
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado"
        )
    
    return tree

@router.put("/{tree_id}", response_model=TreeResponse)
def update_tree(
    tree_id: int,
    tree_data: TreeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualizar el nombre de un árbol.
    Solo el dueño puede editarlo.
    """

    tree = db.query(Tree).filter(
        Tree.id == tree_id,
        Tree.user_id == current_user.id
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado"
        )
    
    tree.name = tree_data.name # type: ignore
    tree.updated_at = datetime.utcnow() # type: ignore
    db.commit()
    db.refresh(tree)

    return tree

@router.delete("/{tree_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tree(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Eliminar un árbol
    Solo el dueño puede eliminarlo.
    Esto también eliminará todas las personas y relaciones (CASCADE).
    """

    tree = db.query(Tree).filter(
        Tree.id == tree_id,
        Tree.user_id == current_user.id
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado"
        )
    
    db.delete(tree)
    db.commit()

    return None