from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from datetime import date

from database import get_db
from app.utils.auth import get_current_user
from app.models.user import User
from app.models.tree import Tree
from app.models.person import Person
from app.models.relationship import Relationship
from app.schemas.person import (
    AddChildRequest,
    AddChildResponse,
    PersonCreate,
    PersonUpdate,
    PersonResponse,
    PersonWithRelationships,
)
from app.schemas.photo import PhotoCommitRequest, PhotoResponse, PhotoUploadRequest, PhotoUploadResponse
from app.services.genealogy import (
    build_genealogy_maps,
    get_tree_person_or_404,
    normalize_progenitor_ids,
    replace_progenitor_relationships,
    serialize_person_with_relationships,
    validate_tree_genealogy,
)
from app.services.descendant_stats import (
    get_person_descendant_stats_map,
    serialize_descendant_stats,
)
from app.services.storage import (
    build_person_photo_key,
    create_presigned_photo_upload_url,
    delete_photo_by_url,
    validate_committed_photo_url,
)

router = APIRouter(prefix="/trees/{tree_id}/persons", tags=["Persons"])


def validate_required_birth_date(birth_date: date | None) -> None:
    if birth_date is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La fecha de nacimiento es requerida",
        )
    if birth_date > date.today():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La fecha de nacimiento no puede estar en el futuro",
        )


def validate_optional_birth_date(birth_date: date | None) -> None:
    if birth_date is not None and birth_date > date.today():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La fecha de nacimiento no puede estar en el futuro",
        )


def verify_tree_owner(tree_id: int, user_id: int, db: Session):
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


def serialize_person_response_with_stats(
    tree: Tree,
    person: Person,
    parents_by_child: dict[int, list[int]],
    children_by_parent: dict[int, list[int]],
) -> dict:
    serialized_person = serialize_person_with_relationships(person, parents_by_child, children_by_parent)
    stats = get_person_descendant_stats_map(tree, [person.id], children_by_parent)[person.id]
    return {
        **serialized_person,
        **serialize_descendant_stats(stats),
    }


def replace_children_relationships(tree: Tree, person_id: int, child_ids: list[int], db: Session):
    db.query(Relationship).filter(
        Relationship.tree_id == tree.id,
        Relationship.parent_id == person_id
    ).delete()

    for child_id in child_ids:
        child = get_tree_person_or_404(tree.id, child_id, db)
        existing_parent_ids = [
            parent_id
            for (parent_id,) in db.query(Relationship.parent_id).filter(
                Relationship.tree_id == tree.id,
                Relationship.child_id == child.id,
            ).all()
        ]
        progenitor_ids = sorted(set(existing_parent_ids + [person_id]))
        replace_progenitor_relationships(tree, child.id, progenitor_ids, db)


@router.get("", response_model=List[PersonWithRelationships])
def get_tree_persons(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore

    persons = db.query(Person).filter(Person.tree_id == tree_id).all()
    parents_by_child, children_by_parent = build_genealogy_maps(tree_id, db)
    stats_by_person_id = get_person_descendant_stats_map(
        tree,
        [person.id for person in persons],
        children_by_parent,
    )
    return [
        {
            **serialize_person_with_relationships(person, parents_by_child, children_by_parent),
            **serialize_descendant_stats(stats_by_person_id[person.id]),
        }
        for person in persons
    ]


@router.post("", response_model=PersonResponse, status_code=status.HTTP_201_CREATED)
def create_person(
    tree_id: int,
    person_data: PersonCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    validate_required_birth_date(person_data.birth_date)
    if person_data.photo_url is not None:
        validate_committed_photo_url(person_data.photo_url)

    try:
        new_person = Person(
            tree_id=tree_id,
            name=person_data.name,
            gender=person_data.gender,
            birth_date=person_data.birth_date,
            photo_url=person_data.photo_url,
        )
        db.add(new_person)
        db.flush()

        progenitor_ids = normalize_progenitor_ids(person_data.progenitor_ids, person_data.parent_id)
        if progenitor_ids:
            replace_progenitor_relationships(tree, new_person.id, progenitor_ids, db)

        if person_data.children_ids:
            replace_children_relationships(tree, new_person.id, person_data.children_ids, db)

        db.flush()
        validate_tree_genealogy(tree, db)

        db.commit()
        db.refresh(new_person)
        parents_by_child, children_by_parent = build_genealogy_maps(tree_id, db)
        return serialize_person_response_with_stats(tree, new_person, parents_by_child, children_by_parent)
    except Exception:
        db.rollback()
        raise


@router.post("/{base_parent_id}/children", response_model=AddChildResponse, status_code=status.HTTP_201_CREATED)
def create_child_from_person(
    tree_id: int,
    base_parent_id: int,
    child_data: AddChildRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    base_parent = get_tree_person_or_404(tree_id, base_parent_id, db)
    validate_required_birth_date(child_data.child.birth_date)
    if child_data.child.photo_url is not None:
        validate_committed_photo_url(child_data.child.photo_url)

    try:
        second_parent = None
        second_parent_id = None

        if child_data.second_parent_mode == "existing":
            if child_data.second_parent_existing_id is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Selecciona el segundo progenitor existente",
                )
            second_parent = get_tree_person_or_404(tree_id, child_data.second_parent_existing_id, db)
            second_parent_id = second_parent.id

        if child_data.second_parent_mode == "create":
            if child_data.second_parent is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Incluye los datos del segundo progenitor",
                )
            validate_required_birth_date(child_data.second_parent.birth_date)
            if child_data.second_parent.photo_url is not None:
                validate_committed_photo_url(child_data.second_parent.photo_url)
            second_parent = Person(
                tree_id=tree_id,
                name=child_data.second_parent.name,
                gender=child_data.second_parent.gender,
                birth_date=child_data.second_parent.birth_date,
                photo_url=child_data.second_parent.photo_url,
            )
            db.add(second_parent)
            db.flush()
            second_parent_id = second_parent.id

        if child_data.second_parent_mode == "none":
            if child_data.second_parent_existing_id is not None or child_data.second_parent is not None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="No envíes segundo progenitor cuando el modo es none",
                )

        progenitor_ids = [base_parent.id]
        if second_parent_id is not None:
            progenitor_ids.append(second_parent_id)

        new_child = Person(
            tree_id=tree_id,
            name=child_data.child.name,
            gender=child_data.child.gender,
            birth_date=child_data.child.birth_date,
            photo_url=child_data.child.photo_url,
        )
        db.add(new_child)
        db.flush()

        replace_progenitor_relationships(tree, new_child.id, progenitor_ids, db)
        db.flush()
        validate_tree_genealogy(tree, db)

        db.commit()
        db.refresh(new_child)
        if second_parent is not None:
            db.refresh(second_parent)

        parents_by_child, children_by_parent = build_genealogy_maps(tree_id, db)
        return AddChildResponse(
            child=serialize_person_response_with_stats(tree, new_child, parents_by_child, children_by_parent),
            second_parent=(
                serialize_person_response_with_stats(tree, second_parent, parents_by_child, children_by_parent)
                if second_parent is not None
                else None
            ),
        )
    except Exception:
        db.rollback()
        raise


@router.post("/{person_id}/photo-upload", response_model=PhotoUploadResponse)
def create_person_photo_upload(
    tree_id: int,
    person_id: int,
    photo_data: PhotoUploadRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    get_tree_person_or_404(tree_id, person_id, db)
    object_key = build_person_photo_key(tree_id, person_id)
    return create_presigned_photo_upload_url(
        object_key,
        photo_data.content_type,
        photo_data.file_size,
    )


@router.put("/{person_id}/photo", response_model=PhotoResponse)
def commit_person_photo(
    tree_id: int,
    person_id: int,
    photo_data: PhotoCommitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    person = get_tree_person_or_404(tree_id, person_id, db)
    validate_committed_photo_url(photo_data.photo_url)
    previous_photo_url = person.photo_url
    person.photo_url = photo_data.photo_url # type: ignore
    db.commit()
    delete_photo_by_url(previous_photo_url)
    return PhotoResponse(photo_url=person.photo_url)


@router.delete("/{person_id}/photo", response_model=PhotoResponse)
def delete_person_photo(
    tree_id: int,
    person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    person = get_tree_person_or_404(tree_id, person_id, db)
    previous_photo_url = person.photo_url
    person.photo_url = None # type: ignore
    db.commit()
    delete_photo_by_url(previous_photo_url)
    return PhotoResponse(photo_url=None)


@router.put("/{person_id}", response_model=PersonResponse)
def update_person(
    tree_id: int,
    person_id: int,
    person_data: PersonUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    person = get_tree_person_or_404(tree_id, person_id, db)
    next_birth_date = person_data.birth_date if person_data.birth_date is not None else person.birth_date
    validate_required_birth_date(next_birth_date)

    try:
        if person_data.name is not None:
            person.name = person_data.name # type: ignore
        if person_data.gender is not None:
            person.gender = person_data.gender # type: ignore
        if person_data.birth_date is not None:
            validate_optional_birth_date(person_data.birth_date)
            person.birth_date = person_data.birth_date # type: ignore
        if person_data.photo_url is not None:
            validate_committed_photo_url(person_data.photo_url)
            person.photo_url = person_data.photo_url # type: ignore

        if person_data.progenitor_ids is not None or person_data.parent_id is not None:
            progenitor_ids = normalize_progenitor_ids(person_data.progenitor_ids, person_data.parent_id)
            replace_progenitor_relationships(tree, person_id, progenitor_ids, db)

        if person_data.children_ids is not None:
            replace_children_relationships(tree, person_id, person_data.children_ids, db)

        db.flush()
        validate_tree_genealogy(tree, db)

        db.commit()
        db.refresh(person)
        parents_by_child, children_by_parent = build_genealogy_maps(tree_id, db)
        return serialize_person_response_with_stats(tree, person, parents_by_child, children_by_parent)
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
    tree = verify_tree_owner(tree_id, current_user.id, db) # type: ignore
    person = get_tree_person_or_404(tree_id, person_id, db)

    if person_id in {tree.root_person_id, tree.founder_person_1_id, tree.founder_person_2_id}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes eliminar una persona fundadora mientras siga definida en el árbol"
        )

    previous_photo_url = person.photo_url
    db.delete(person)
    db.commit()
    delete_photo_by_url(previous_photo_url)

    return None
