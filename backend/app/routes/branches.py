import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.models.branch_link import BranchLink
from app.models.person import Person
from app.models.tree import Tree
from app.models.user import User
from app.routes.trees import build_children_map, get_owned_tree_or_404
from app.schemas.branch import BranchLinkResponse, BranchPublicResponse, BranchPublicRootPerson
from app.utils.auth import get_current_user
from database import get_db

router = APIRouter(tags=["Branches"])


def _serialize_branch_link(branch_link: BranchLink, root_person_name: str) -> BranchLinkResponse:
    return BranchLinkResponse(
        id=branch_link.id,
        tree_id=branch_link.tree_id,
        root_person_id=branch_link.root_person_id,
        root_person_name=root_person_name,
        token=branch_link.token,
        status=branch_link.status,
        created_at=branch_link.created_at,
        updated_at=branch_link.updated_at,
        published_at=branch_link.published_at,
    )


@router.post("/trees/{tree_id}/branches/{root_person_id}/link", response_model=BranchLinkResponse)
def create_or_regenerate_branch_link(
    tree_id: int,
    root_person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db)  # type: ignore[arg-type]

    if not tree.root_person_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Define la raíz del árbol antes de generar links de ramas",
        )

    children_map = build_children_map(tree_id, db)
    direct_children_ids = set(children_map.get(tree.root_person_id, []))
    if root_person_id not in direct_children_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Solo se pueden generar links para hijos directos de la raíz del árbol",
        )

    root_person = db.query(Person).filter(
        Person.id == root_person_id,
        Person.tree_id == tree_id,
    ).first()
    if not root_person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La persona de la rama no existe en este árbol",
        )

    branch_link = db.query(BranchLink).filter(
        BranchLink.tree_id == tree_id,
        BranchLink.root_person_id == root_person_id,
    ).first()

    token = secrets.token_urlsafe(24)
    if branch_link:
        branch_link.token = token
        branch_link.status = "draft"
    else:
        branch_link = BranchLink(
            tree_id=tree_id,
            root_person_id=root_person_id,
            token=token,
            status="draft",
        )
        db.add(branch_link)

    db.commit()
    db.refresh(branch_link)

    return _serialize_branch_link(branch_link, root_person.name)


@router.get("/branches/{token}", response_model=BranchPublicResponse)
def get_branch_by_token(
    token: str,
    db: Session = Depends(get_db),
):
    branch_link = db.query(BranchLink).filter(BranchLink.token == token).first()
    if not branch_link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Link de rama inválido o expirado",
        )

    tree = db.query(Tree).filter(Tree.id == branch_link.tree_id).first()
    root_person = db.query(Person).filter(Person.id == branch_link.root_person_id).first()
    if not tree or not root_person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La rama asociada a este link ya no está disponible",
        )

    return BranchPublicResponse(
        token=branch_link.token,
        status=branch_link.status,
        tree_name=tree.name,
        root_person=BranchPublicRootPerson(id=root_person.id, name=root_person.name),
    )
