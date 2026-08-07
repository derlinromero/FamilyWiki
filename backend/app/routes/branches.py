import secrets
from collections import defaultdict, deque
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.sql import func

from app.models.branch_draft_person import BranchDraftPerson
from app.models.branch_draft_relationship import BranchDraftRelationship
from app.models.branch_link import BranchLink
from app.models.person import Person
from app.models.relationship import Relationship
from app.models.tree import Tree
from app.models.user import User
from app.routes.trees import build_children_map, get_owned_tree_or_404
from app.services.genealogy import get_founder_ids
from app.schemas.branch import (
    BranchDraftPayload,
    BranchDraftPersonInput,
    BranchDraftRelationshipInput,
    BranchLinkResponse,
    BranchPreviewNode,
    BranchPreviewResponse,
    BranchPublicResponse,
    BranchPublicRootPerson,
)
from app.schemas.photo import PhotoCommitRequest, PhotoResponse, PhotoUploadRequest, PhotoUploadResponse
from app.services.storage import (
    build_branch_draft_photo_key,
    copy_photo_to_person_url,
    create_presigned_photo_upload_url,
    delete_photo_by_url,
    validate_committed_photo_url,
)
from app.utils.auth import get_current_user
from database import get_db

router = APIRouter(tags=["Branches"])

EDITABLE_BRANCH_STATUSES = {"draft"}
READ_ONLY_BRANCH_STATUSES = {"published", "locked"}


def _validate_optional_birth_date(birth_date: date | None) -> None:
    if birth_date is not None and birth_date > date.today():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La fecha de nacimiento no puede estar en el futuro",
        )


def _validate_required_birth_date(birth_date: date | None) -> None:
    if birth_date is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La fecha de nacimiento es requerida",
        )
    _validate_optional_birth_date(birth_date)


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
        locked_at=branch_link.locked_at,
    )


def _get_admin_branch_link_or_404(
    tree_id: int,
    root_person_id: int,
    current_user: User,
    db: Session,
) -> tuple[Tree, Person, BranchLink]:
    tree = get_owned_tree_or_404(tree_id, current_user.id, db)  # type: ignore[arg-type]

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
    if not branch_link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La rama todavía no tiene un link generado",
        )

    return tree, root_person, branch_link


def _serialize_branch_draft(branch_link: BranchLink) -> BranchDraftPayload:
    persons = sorted(branch_link.draft_persons, key=lambda person: person.id)
    relationships = sorted(
        branch_link.draft_relationships,
        key=lambda relationship: (
            0 if relationship.parent_type == "branch_root" else 1,
            relationship.parent_draft_person.local_key if relationship.parent_draft_person else "",
            relationship.child_draft_person.local_key,
        ),
    )

    return BranchDraftPayload(
        persons=[
            BranchDraftPersonInput(
                local_key=person.local_key,
                name=person.name,
                gender=person.gender,
                birth_date=person.birth_date,
                photo_url=person.photo_url,
                photo_unavailable=person.photo_unavailable,
            )
            for person in persons
        ],
        relationships=[
            BranchDraftRelationshipInput(
                parent_key=relationship.parent_draft_person.local_key if relationship.parent_draft_person else None,
                child_key=relationship.child_draft_person.local_key,
            )
            for relationship in relationships
        ],
    )


def _get_branch_link_by_token_or_404(token: str, db: Session) -> BranchLink:
    branch_link = (
        db.query(BranchLink)
        .options(
            joinedload(BranchLink.draft_persons),
            joinedload(BranchLink.draft_relationships).joinedload(BranchDraftRelationship.parent_draft_person),
            joinedload(BranchLink.draft_relationships).joinedload(BranchDraftRelationship.child_draft_person),
        )
        .filter(BranchLink.token == token)
        .first()
    )
    if not branch_link:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Link de rama inválido o expirado",
        )
    return branch_link


def _validate_branch_is_writable(branch_link: BranchLink) -> None:
    if branch_link.status in READ_ONLY_BRANCH_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Esta rama ya no permite cambios",
        )
    if branch_link.status not in EDITABLE_BRANCH_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El estado actual de la rama no permite guardar borradores",
        )


def _get_branch_draft_person_or_404(branch_link: BranchLink, local_key: str) -> BranchDraftPerson:
    for draft_person in branch_link.draft_persons:
        if draft_person.local_key == local_key:
            return draft_person
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="La persona del borrador no existe en esta rama",
    )


def _normalize_name(name: str) -> str:
    return " ".join(name.strip().split())


def _build_preview(root_name: str, payload: BranchDraftPayload) -> BranchPreviewResponse:
    person_by_key = {person.local_key: person for person in payload.persons}
    children_by_parent: dict[str | None, list[str]] = defaultdict(list)
    for relationship in payload.relationships:
        children_by_parent[relationship.parent_key].append(relationship.child_key)

    def build_node(local_key: str | None) -> BranchPreviewNode:
        if local_key is None:
            return BranchPreviewNode(
                local_key=None,
                name=root_name,
                children=[build_node(child_key) for child_key in children_by_parent.get(None, [])],
            )
        person = person_by_key[local_key]
        return BranchPreviewNode(
            local_key=local_key,
            name=person.name,
            children=[build_node(child_key) for child_key in children_by_parent.get(local_key, [])],
        )

    warnings: list[str] = []
    seen_names_by_parent: dict[str | None, set[str]] = defaultdict(set)
    for relationship in payload.relationships:
        parent_key = relationship.parent_key
        child_name = _normalize_name(person_by_key[relationship.child_key].name).lower()
        if child_name in seen_names_by_parent[parent_key]:
            warnings.append(
                f"Nombre duplicado bajo el mismo padre: {person_by_key[relationship.child_key].name}"
            )
        seen_names_by_parent[parent_key].add(child_name)

    return BranchPreviewResponse(root=build_node(None), warnings=warnings)


def _validate_branch_draft_payload(
    payload: BranchDraftPayload,
    root_person: Person | None = None,
    validate_photo_urls: bool = True,
) -> None:
    person_by_key: dict[str, BranchDraftPersonInput] = {}
    normalized_name_by_key: dict[str, str] = {}
    seen_relationships: set[tuple[str | None, str]] = set()
    children_by_parent: dict[str | None, list[str]] = defaultdict(list)
    parents_by_child: dict[str, list[str | None]] = defaultdict(list)

    for person in payload.persons:
        normalized_name = _normalize_name(person.name)
        if not person.local_key.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cada persona del borrador debe tener local_key",
            )
        if not normalized_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cada persona del borrador debe tener un nombre válido",
            )
        if person.local_key in person_by_key:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"local_key duplicado en borrador: {person.local_key}",
            )
        _validate_optional_birth_date(person.birth_date)
        if validate_photo_urls and person.photo_url is not None:
            validate_committed_photo_url(person.photo_url)
        person_by_key[person.local_key] = person
        normalized_name_by_key[person.local_key] = normalized_name.lower()

    for relationship in payload.relationships:
        parent_key = relationship.parent_key
        child_key = relationship.child_key

        if child_key not in person_by_key:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"child_key no existe en persons: {child_key}",
            )
        if parent_key is not None and parent_key not in person_by_key:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"parent_key no existe en persons: {parent_key}",
            )
        if parent_key == child_key:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Una persona no puede ser su propio padre en el borrador",
            )

        relationship_key = (parent_key, child_key)
        if relationship_key in seen_relationships:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No se permiten relaciones duplicadas en el borrador",
            )
        seen_relationships.add(relationship_key)

        if len(parents_by_child[child_key]) >= 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Cada persona del borrador solo puede tener hasta dos progenitores: {child_key}",
            )
        parents_by_child[child_key].append(parent_key)

        parent_refs = parents_by_child[child_key]
        if len(parent_refs) == 2:
            parent_genders = [
                root_person.gender if parent_ref is None and root_person else person_by_key[parent_ref].gender
                for parent_ref in parent_refs
                if parent_ref is None or parent_ref in person_by_key
            ]
            if len(parent_genders) == 2 and parent_genders[0] and parent_genders[1] and parent_genders[0] == parent_genders[1]:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Dos progenitores del borrador deben tener géneros distintos",
                )

        children_by_parent[parent_key].append(child_key)

    for person_key in person_by_key:
        if person_key not in parents_by_child:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Persona sin relación padre-hijo en borrador: {person_key}",
            )

    incoming_count = {person_key: 0 for person_key in person_by_key}
    for _, child_key in seen_relationships:
        incoming_count[child_key] += 1

    if any(count < 1 or count > 2 for count in incoming_count.values()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cada persona del borrador debe aparecer una o dos veces como hijo",
        )

    reachable: set[str] = set()
    queue: deque[str] = deque(children_by_parent.get(None, []))
    while queue:
        current_key = queue.popleft()
        if current_key in reachable:
            continue
        reachable.add(current_key)
        queue.extend(children_by_parent.get(current_key, []))

    if len(reachable) != len(person_by_key):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="El borrador contiene nodos desconectados o ciclos",
        )


def _validate_branch_publishable(branch_link: BranchLink, payload: BranchDraftPayload, db: Session) -> None:
    _validate_branch_is_writable(branch_link)

    if not payload.persons:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La rama debe tener al menos un descendiente antes de publicar",
        )

    root_person = db.query(Person).filter(Person.id == branch_link.root_person_id).first()
    if not root_person:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La persona raíz de esta rama ya no existe",
        )
    _validate_branch_draft_payload(payload, root_person)
    for person in payload.persons:
        if person.gender is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{person.name} debe tener género antes de publicar",
            )
        _validate_required_birth_date(person.birth_date)
        if person.photo_url is None and not person.photo_unavailable:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{person.name} debe tener foto o marcar que no tiene foto antes de publicar",
            )

    existing_children = (
        db.query(Relationship)
        .filter(
            Relationship.tree_id == branch_link.tree_id,
            Relationship.parent_id == branch_link.root_person_id,
        )
        .first()
    )
    if existing_children:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "No se puede publicar esta rama porque ya existen descendientes en el árbol final "
                "bajo esta persona. Revísala desde el panel de administrador."
            ),
        )


@router.post("/trees/{tree_id}/branches/{root_person_id}/link", response_model=BranchLinkResponse)
def create_or_regenerate_branch_link(
    tree_id: int,
    root_person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db)  # type: ignore[arg-type]

    founder_ids = get_founder_ids(tree)
    if not founder_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Define al menos un fundador del árbol antes de generar links de ramas",
        )

    children_map = build_children_map(tree_id, db)
    direct_children_ids = {
        child_id
        for founder_id in founder_ids
        for child_id in children_map.get(founder_id, [])
        if child_id not in founder_ids
    }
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
        if branch_link.status == "locked":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede regenerar el link de una rama bloqueada",
            )
        branch_link.token = token
        branch_link.locked_at = None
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


@router.post("/trees/{tree_id}/branches/{root_person_id}/lock", response_model=BranchLinkResponse)
def lock_branch_link(
    tree_id: int,
    root_person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _, root_person, branch_link = _get_admin_branch_link_or_404(
        tree_id,
        root_person_id,
        current_user,
        db,
    )

    if branch_link.status != "published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo se pueden bloquear ramas publicadas",
        )

    branch_link.status = "locked"
    branch_link.locked_at = func.now()
    db.commit()
    db.refresh(branch_link)
    return _serialize_branch_link(branch_link, root_person.name)


@router.post("/trees/{tree_id}/branches/{root_person_id}/unlock", response_model=BranchLinkResponse)
def unlock_branch_link(
    tree_id: int,
    root_person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _, root_person, branch_link = _get_admin_branch_link_or_404(
        tree_id,
        root_person_id,
        current_user,
        db,
    )

    if branch_link.status != "locked":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo se pueden desbloquear ramas bloqueadas",
        )

    branch_link.status = "published"
    branch_link.locked_at = None
    db.commit()
    db.refresh(branch_link)
    return _serialize_branch_link(branch_link, root_person.name)


@router.get(
    "/branches/{token}",
    response_model=BranchPublicResponse,
)
def get_branch_by_token(
    token: str,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)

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
        root_person=BranchPublicRootPerson(
            id=root_person.id,
            name=root_person.name,
            gender=root_person.gender,
            birth_date=root_person.birth_date,
            photo_url=root_person.photo_url,
        ),
        draft=_serialize_branch_draft(branch_link),
    )


@router.put(
    "/branches/{token}/draft",
    response_model=BranchPublicResponse,
)
def save_branch_draft(
    token: str,
    payload: BranchDraftPayload,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    _validate_branch_is_writable(branch_link)
    root_person = db.query(Person).filter(Person.id == branch_link.root_person_id).first()
    tree = db.query(Tree).filter(Tree.id == branch_link.tree_id).first()
    if not root_person or not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La rama asociada a este link ya no está disponible",
        )
    _validate_branch_draft_payload(payload, root_person, validate_photo_urls=False)

    existing_draft_person_ids = [draft_person.id for draft_person in branch_link.draft_persons]
    db.query(BranchDraftRelationship).filter(
        BranchDraftRelationship.branch_link_id == branch_link.id
    ).delete(synchronize_session=False)
    if existing_draft_person_ids:
        db.query(BranchDraftPerson).filter(
            BranchDraftPerson.id.in_(existing_draft_person_ids)
        ).delete(synchronize_session=False)
    db.flush()
    db.expunge_all()

    branch_link = _get_branch_link_by_token_or_404(token, db)

    draft_persons_by_key: dict[str, BranchDraftPerson] = {}
    for person in payload.persons:
        draft_person = BranchDraftPerson(
            branch_link_id=branch_link.id,
            local_key=person.local_key,
            name=_normalize_name(person.name),
            gender=person.gender,
            birth_date=person.birth_date,
            photo_url=person.photo_url,
            photo_unavailable=person.photo_unavailable,
        )
        db.add(draft_person)
        db.flush()
        draft_persons_by_key[person.local_key] = draft_person

    for relationship in payload.relationships:
        parent_key = relationship.parent_key
        db.add(
            BranchDraftRelationship(
                branch_link_id=branch_link.id,
                parent_type="branch_root" if parent_key is None else "draft_person",
                parent_draft_person_id=(
                    None if parent_key is None else draft_persons_by_key[parent_key].id
                ),
                child_draft_person_id=draft_persons_by_key[relationship.child_key].id,
            )
        )

    db.commit()
    refreshed_branch = _get_branch_link_by_token_or_404(token, db)
    return BranchPublicResponse(
        token=refreshed_branch.token,
        status=refreshed_branch.status,
        tree_name=tree.name,
        root_person=BranchPublicRootPerson(
            id=root_person.id,
            name=root_person.name,
            gender=root_person.gender,
            birth_date=root_person.birth_date,
            photo_url=root_person.photo_url,
        ),
        draft=_serialize_branch_draft(refreshed_branch),
    )


@router.post("/branches/{token}/draft-persons/{local_key}/photo-upload", response_model=PhotoUploadResponse)
def create_branch_draft_photo_upload(
    token: str,
    local_key: str,
    photo_data: PhotoUploadRequest,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    _validate_branch_is_writable(branch_link)
    _get_branch_draft_person_or_404(branch_link, local_key)
    object_key = build_branch_draft_photo_key(branch_link.id, local_key)
    return create_presigned_photo_upload_url(
        object_key,
        photo_data.content_type,
        photo_data.file_size,
    )


@router.put("/branches/{token}/draft-persons/{local_key}/photo", response_model=PhotoResponse)
def commit_branch_draft_photo(
    token: str,
    local_key: str,
    photo_data: PhotoCommitRequest,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    _validate_branch_is_writable(branch_link)
    draft_person = _get_branch_draft_person_or_404(branch_link, local_key)
    validate_committed_photo_url(photo_data.photo_url)
    previous_photo_url = draft_person.photo_url
    draft_person.photo_url = photo_data.photo_url
    draft_person.photo_unavailable = False
    db.commit()
    delete_photo_by_url(previous_photo_url)
    return PhotoResponse(photo_url=draft_person.photo_url)


@router.delete("/branches/{token}/draft-persons/{local_key}/photo", response_model=PhotoResponse)
def delete_branch_draft_photo(
    token: str,
    local_key: str,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    _validate_branch_is_writable(branch_link)
    draft_person = _get_branch_draft_person_or_404(branch_link, local_key)
    previous_photo_url = draft_person.photo_url
    draft_person.photo_url = None
    db.commit()
    delete_photo_by_url(previous_photo_url)
    return PhotoResponse(photo_url=None)


@router.get("/branches/{token}/preview", response_model=BranchPreviewResponse)
def get_branch_preview(
    token: str,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    root_person = db.query(Person).filter(Person.id == branch_link.root_person_id).first()
    if not root_person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La rama asociada a este link ya no está disponible",
        )

    payload = _serialize_branch_draft(branch_link)
    _validate_branch_draft_payload(payload, root_person)
    return _build_preview(root_person.name, payload)


@router.post(
    "/branches/{token}/publish",
    response_model=BranchPublicResponse,
)
def publish_branch(
    token: str,
    db: Session = Depends(get_db),
):
    branch_link = _get_branch_link_by_token_or_404(token, db)
    payload = _serialize_branch_draft(branch_link)
    _validate_branch_publishable(branch_link, payload, db)

    published_persons_by_key: dict[str, Person] = {}
    draft_persons = sorted(branch_link.draft_persons, key=lambda person: person.id)
    root_relationships = [
        relationship
        for relationship in branch_link.draft_relationships
        if relationship.parent_type == "branch_root"
    ]
    nested_relationships = [
        relationship
        for relationship in branch_link.draft_relationships
        if relationship.parent_type == "draft_person"
    ]

    for draft_person in draft_persons:
        person = Person(
            tree_id=branch_link.tree_id,
            name=draft_person.name,
            gender=draft_person.gender,
            birth_date=draft_person.birth_date,
            photo_url=None,
        )
        db.add(person)
        db.flush()
        if draft_person.photo_url:
            person.photo_url = copy_photo_to_person_url(
                draft_person.photo_url,
                branch_link.tree_id,
                person.id,
            )
            draft_person.photo_url = person.photo_url
        published_persons_by_key[draft_person.local_key] = person

    for relationship in root_relationships:
        child_person = published_persons_by_key[relationship.child_draft_person.local_key]
        db.add(
            Relationship(
                tree_id=branch_link.tree_id,
                parent_id=branch_link.root_person_id,
                child_id=child_person.id,
            )
        )

    for relationship in nested_relationships:
        parent_key = relationship.parent_draft_person.local_key
        child_key = relationship.child_draft_person.local_key
        db.add(
            Relationship(
                tree_id=branch_link.tree_id,
                parent_id=published_persons_by_key[parent_key].id,
                child_id=published_persons_by_key[child_key].id,
            )
        )

    branch_link.status = "published"
    branch_link.published_at = func.now()
    db.commit()

    refreshed_branch = _get_branch_link_by_token_or_404(token, db)
    tree = db.query(Tree).filter(Tree.id == refreshed_branch.tree_id).first()
    root_person = db.query(Person).filter(Person.id == refreshed_branch.root_person_id).first()
    if not tree or not root_person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La rama asociada a este link ya no está disponible",
        )

    return BranchPublicResponse(
        token=refreshed_branch.token,
        status=refreshed_branch.status,
        tree_name=tree.name,
        root_person=BranchPublicRootPerson(
            id=root_person.id,
            name=root_person.name,
            gender=root_person.gender,
            birth_date=root_person.birth_date,
            photo_url=root_person.photo_url,
        ),
        draft=_serialize_branch_draft(refreshed_branch),
    )
