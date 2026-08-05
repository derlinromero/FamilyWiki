from collections import defaultdict, deque

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.person import Person
from app.models.relationship import Relationship
from app.models.tree import Tree


def normalize_progenitor_ids(progenitor_ids: list[int] | None, parent_id: int | None = None) -> list[int]:
    if progenitor_ids is not None:
        return progenitor_ids
    if parent_id is None or parent_id == 0:
        return []
    return [parent_id]


def get_founder_ids(tree: Tree) -> list[int]:
    return [
        founder_id
        for founder_id in [tree.founder_person_1_id, tree.founder_person_2_id]
        if founder_id is not None
    ]


def build_genealogy_maps(tree_id: int, db: Session) -> tuple[dict[int, list[int]], dict[int, list[int]]]:
    relationships = db.query(Relationship.parent_id, Relationship.child_id).filter(
        Relationship.tree_id == tree_id
    ).all()
    parents_by_child: dict[int, list[int]] = defaultdict(list)
    children_by_parent: dict[int, list[int]] = defaultdict(list)

    for parent_id, child_id in relationships:
        parents_by_child[child_id].append(parent_id)
        children_by_parent[parent_id].append(child_id)

    return dict(parents_by_child), dict(children_by_parent)


def collect_descendant_ids(person_id: int, children_by_parent: dict[int, list[int]]) -> set[int]:
    descendants: set[int] = set()
    queue = deque(children_by_parent.get(person_id, []))

    while queue:
        current_id = queue.popleft()
        if current_id in descendants:
            continue
        descendants.add(current_id)
        queue.extend(children_by_parent.get(current_id, []))

    return descendants


def get_descendant_ids_for_founders(founder_ids: list[int], children_by_parent: dict[int, list[int]]) -> set[int]:
    descendants: set[int] = set()
    for founder_id in founder_ids:
        descendants.update(collect_descendant_ids(founder_id, children_by_parent))
    descendants.difference_update(founder_ids)
    return descendants


def get_generation_by_person_id(
    founder_ids: list[int],
    children_by_parent: dict[int, list[int]],
) -> dict[int, int]:
    generation_by_person_id: dict[int, int] = {}
    queue = deque((founder_id, 0) for founder_id in founder_ids)

    while queue:
        person_id, generation = queue.popleft()
        current_generation = generation_by_person_id.get(person_id)
        if current_generation is not None and current_generation <= generation:
            continue

        generation_by_person_id[person_id] = generation
        for child_id in children_by_parent.get(person_id, []):
            queue.append((child_id, generation + 1))

    return generation_by_person_id


def validate_same_generation_progenitors(
    progenitor_ids: list[int],
    generation_by_person_id: dict[int, int],
) -> None:
    if len(progenitor_ids) != 2:
        return

    generations = [
        generation_by_person_id[progenitor_id]
        for progenitor_id in progenitor_ids
        if progenitor_id in generation_by_person_id
    ]
    if len(generations) == 2 and generations[0] != generations[1]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dos progenitores deben pertenecer a la misma generación del árbol",
        )


def get_tree_person_or_404(tree_id: int, person_id: int, db: Session) -> Person:
    person = db.query(Person).filter(
        Person.id == person_id,
        Person.tree_id == tree_id,
    ).first()
    if not person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Persona no encontrada",
        )
    return person


def serialize_person_with_relationships(
    person: Person,
    parents_by_child: dict[int, list[int]],
    children_by_parent: dict[int, list[int]],
) -> dict:
    progenitor_ids = sorted(parents_by_child.get(person.id, []))
    children_ids = sorted(children_by_parent.get(person.id, []))
    return {
        "id": person.id,
        "tree_id": person.tree_id,
        "name": person.name,
        "gender": person.gender,
        "birth_date": person.birth_date,
        "photo_url": person.photo_url,
        "created_at": person.created_at,
        "progenitor_ids": progenitor_ids,
        "parent_id": progenitor_ids[0] if progenitor_ids else None,
        "children_ids": children_ids,
    }


def validate_founders(tree: Tree, founder_ids: list[int], db: Session) -> None:
    if len(founder_ids) > 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Un árbol solo puede tener hasta dos fundadores",
        )
    if len(founder_ids) != len(set(founder_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Los fundadores no pueden ser la misma persona",
        )

    for founder_id in founder_ids:
        get_tree_person_or_404(tree.id, founder_id, db)

    parents_by_child, _ = build_genealogy_maps(tree.id, db)
    founders_with_parents = [
        founder_id
        for founder_id in founder_ids
        if parents_by_child.get(founder_id)
    ]
    if founders_with_parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Una persona fundadora no puede tener progenitores",
        )


def validate_progenitor_replacement(
    tree: Tree,
    child_id: int,
    progenitor_ids: list[int],
    db: Session,
) -> None:
    get_tree_person_or_404(tree.id, child_id, db)

    if len(progenitor_ids) > 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Una persona no puede tener más de dos progenitores",
        )
    if len(progenitor_ids) != len(set(progenitor_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No se puede seleccionar el mismo progenitor dos veces",
        )
    if child_id in progenitor_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Una persona no puede ser su propio progenitor",
        )

    founder_ids = set(get_founder_ids(tree))
    if child_id in founder_ids and progenitor_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Una persona fundadora no puede tener progenitores",
        )
    progenitors = [
        get_tree_person_or_404(tree.id, progenitor_id, db)
        for progenitor_id in progenitor_ids
    ]
    if len(progenitors) == 2 and progenitors[0].gender == progenitors[1].gender:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dos progenitores deben tener géneros distintos",
        )

    parents_by_child, children_by_parent = build_genealogy_maps(tree.id, db)
    current_parent_ids = set(parents_by_child.get(child_id, []))
    proposed_parent_ids = set(progenitor_ids)
    for removed_parent_id in current_parent_ids - proposed_parent_ids:
        if child_id in children_by_parent.get(removed_parent_id, []):
            children_by_parent[removed_parent_id] = [
                existing_child_id
                for existing_child_id in children_by_parent[removed_parent_id]
                if existing_child_id != child_id
            ]
    for added_parent_id in proposed_parent_ids - current_parent_ids:
        children_by_parent.setdefault(added_parent_id, []).append(child_id)

    for progenitor_id in progenitor_ids:
        if progenitor_id in collect_descendant_ids(child_id, children_by_parent):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La operación genera un ciclo inválido en el árbol",
            )

    generation_by_person_id = get_generation_by_person_id(get_founder_ids(tree), children_by_parent)
    validate_same_generation_progenitors(progenitor_ids, generation_by_person_id)


def replace_progenitor_relationships(
    tree: Tree,
    child_id: int,
    progenitor_ids: list[int],
    db: Session,
) -> None:
    validate_progenitor_replacement(tree, child_id, progenitor_ids, db)
    db.query(Relationship).filter(
        Relationship.tree_id == tree.id,
        Relationship.child_id == child_id,
    ).delete()
    for progenitor_id in progenitor_ids:
        db.add(
            Relationship(
                tree_id=tree.id,
                child_id=child_id,
                parent_id=progenitor_id,
            )
        )


def validate_tree_genealogy(tree: Tree, db: Session) -> None:
    founder_ids = get_founder_ids(tree)
    validate_founders(tree, founder_ids, db)

    person_ids = {
        person_id
        for (person_id,) in db.query(Person.id).filter(Person.tree_id == tree.id).all()
    }
    parents_by_child, children_by_parent = build_genealogy_maps(tree.id, db)
    descendant_ids = get_descendant_ids_for_founders(founder_ids, children_by_parent)
    generation_by_person_id = get_generation_by_person_id(founder_ids, children_by_parent)

    for person_id in person_ids:
        parent_ids = parents_by_child.get(person_id, [])
        if len(parent_ids) > 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Una persona no puede tener más de dos progenitores",
            )
        if person_id in founder_ids and parent_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Una persona fundadora no puede tener progenitores",
            )
        if person_id in descendant_ids and not parent_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Toda persona descendiente del núcleo fundador debe tener al menos un progenitor",
            )
        validate_same_generation_progenitors(parent_ids, generation_by_person_id)

    for person_id in person_ids:
        if person_id in collect_descendant_ids(person_id, children_by_parent):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La operación genera un ciclo inválido en el árbol",
            )
