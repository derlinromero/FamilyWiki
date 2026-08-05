from io import StringIO
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime, UTC
import uuid
import re

from database import get_db
from app.utils.auth import get_current_user
from app.models.user import User
from app.models.tree import Tree
from app.models.person import Person
from app.models.branch_link import BranchLink
from app.schemas.tree import (
    TreeCreate,
    TreeUpdate,
    TreeResponse,
    TreeListResponse,
    TreeRootUpdate,
    TreeFoundersUpdate,
    TreeBranchSummary,
)
from app.services.genealogy import (
    build_genealogy_maps,
    get_founder_ids,
    validate_founders,
    validate_tree_genealogy,
)
from app.services.descendant_stats import (
    DescendantStats,
    get_person_descendant_stats_map,
    get_tree_descendant_stats,
    serialize_descendant_stats,
)

router = APIRouter(prefix="/trees", tags=["Trees"])


def get_owned_tree_or_404(tree_id: int, user_id: int, db: Session) -> Tree:
    tree = db.query(Tree).filter(
        Tree.id == tree_id,
        Tree.user_id == user_id
    ).first()

    if not tree:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Árbol no encontrado"
        )
    return tree


def build_children_map(tree_id: int, db: Session) -> dict[int, list[int]]:
    _, children_by_parent = build_genealogy_maps(tree_id, db)
    return children_by_parent


def serialize_tree_with_stats(tree: Tree, db: Session) -> dict:
    _, children_by_parent = build_genealogy_maps(tree.id, db)
    return {
        "id": tree.id,
        "user_id": tree.user_id,
        "name": tree.name,
        "share_token": tree.share_token,
        "public_theme": tree.public_theme or "amber",
        "root_person_id": tree.root_person_id,
        "founder_person_1_id": tree.founder_person_1_id,
        "founder_person_2_id": tree.founder_person_2_id,
        **serialize_descendant_stats(get_tree_descendant_stats(tree, children_by_parent)),
        "created_at": tree.created_at,
        "updated_at": tree.updated_at,
    }


def sanitize_export_filename(name: str) -> str:
    normalized = unicodedata.normalize("NFD", name.strip())
    ascii_name = normalized.encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", ascii_name)
    return cleaned.strip("._") or "arbol"


def normalize_tree_name(name: str) -> str:
    stripped_name = name.strip()
    without_family_prefix = re.sub(r"^familia\b\s*", "", stripped_name, flags=re.IGNORECASE).strip()
    return f"Familia {without_family_prefix}" if without_family_prefix else "Familia"


def format_generation_label(generation: int, count: int) -> str:
    if generation == 1:
        return "hijo" if count == 1 else "hijos"
    if generation == 2:
        return "nieto" if count == 1 else "nietos"
    if generation == 3:
        return "bisnieto" if count == 1 else "bisnietos"
    if generation == 4:
        return "tataranieto" if count == 1 else "tataranietos"
    if generation == 5:
        return "chozno" if count == 1 else "choznos"
    return f"{generation}ta generación"


def format_descendant_stats_inline(stats: DescendantStats) -> str:
    if not stats.descendants_total:
        return "Sin descendientes registrados"

    total_label = "descendiente" if stats.descendants_total == 1 else "descendientes"
    generation_parts = [
        f"{generation_count.count} {format_generation_label(generation_count.generation, generation_count.count)}"
        for generation_count in stats.descendants_by_generation
    ]
    return f"{stats.descendants_total} {total_label} ({', '.join(generation_parts)})"


def build_tree_export_text(
    founder_ids: list[int],
    people_by_id: dict[int, Person],
    children_map: dict[int, list[int]],
    tree_stats: DescendantStats,
) -> str:
    missing_founder_ids = [
        founder_id
        for founder_id in founder_ids
        if founder_id not in people_by_id
    ]
    if missing_founder_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uno de los fundadores configurados ya no existe en el árbol"
        )

    output = StringIO()
    visited: set[int] = set()

    def write_person(person_id: int, depth: int):
        if person_id in visited:
            return

        visited.add(person_id)
        person = people_by_id[person_id]
        prefix = "" if depth == 0 else f"{'  ' * (depth - 1)}- "
        output.write(f"{prefix}{person.name}\n")

        child_ids = sorted(
            children_map.get(person_id, []),
            key=lambda child_id: (people_by_id[child_id].name.lower(), child_id)
        )
        for child_id in child_ids:
            if child_id in people_by_id:
                write_person(child_id, depth + 1)

    if len(founder_ids) == 1:
        founder_id = founder_ids[0]
        output.write(f"{people_by_id[founder_id].name}\n")
        output.write(f"Descendencia del fundador: {format_descendant_stats_inline(tree_stats)}\n")
        visited.add(founder_id)
        child_ids = sorted(
            [
                child_id
                for child_id in children_map.get(founder_id, [])
                if child_id in people_by_id
            ],
            key=lambda child_id: (people_by_id[child_id].name.lower(), child_id)
        )
        output.write("\n")
        for child_id in child_ids:
            write_person(child_id, 1)
    else:
        founder_names = [
            people_by_id[founder_id].name
            for founder_id in founder_ids
        ]
        output.write(f"{' y '.join(founder_names)}\n")
        output.write(f"Descendencia del núcleo fundador: {format_descendant_stats_inline(tree_stats)}\n")
        visited.update(founder_ids)
        direct_child_ids = sorted(
            {
                child_id
                for founder_id in founder_ids
                for child_id in children_map.get(founder_id, [])
                if child_id in people_by_id and child_id not in founder_ids
            },
            key=lambda child_id: (people_by_id[child_id].name.lower(), child_id)
        )
        output.write("\n")
        for child_id in direct_child_ids:
            write_person(child_id, 1)

    return output.getvalue().rstrip()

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
    return [serialize_tree_with_stats(tree, db) for tree in trees]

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
        name = normalize_tree_name(tree_data.name),
        share_token = share_token,
        public_theme = tree_data.public_theme
    )

    db.add(new_tree)
    db.commit()
    db.refresh(new_tree)

    return serialize_tree_with_stats(new_tree, db)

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

    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore
    return serialize_tree_with_stats(tree, db)

@router.put("/{tree_id}", response_model=TreeResponse)
def update_tree(
    tree_id: int,
    tree_data: TreeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualizar los datos configurables de un árbol.
    Solo el dueño puede editarlo.
    """

    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore
    
    if tree_data.name is not None:
        tree.name = normalize_tree_name(tree_data.name) # type: ignore
    if tree_data.public_theme is not None:
        tree.public_theme = tree_data.public_theme # type: ignore
    tree.updated_at = datetime.now(UTC).replace(tzinfo=None) # type: ignore
    db.commit()
    db.refresh(tree)

    return serialize_tree_with_stats(tree, db)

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

    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore
    
    db.delete(tree)
    db.commit()

    return None


@router.put("/{tree_id}/root", response_model=TreeResponse)
def set_tree_root(
    tree_id: int,
    root_data: TreeRootUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore

    root_person = db.query(Person).filter(
        Person.id == root_data.root_person_id,
        Person.tree_id == tree_id
    ).first()

    if not root_person:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La persona raíz no existe en este árbol"
        )

    tree.root_person_id = root_person.id # type: ignore
    tree.founder_person_1_id = root_person.id # type: ignore
    tree.founder_person_2_id = None # type: ignore
    tree.updated_at = datetime.now(UTC).replace(tzinfo=None) # type: ignore
    validate_tree_genealogy(tree, db)
    db.commit()
    db.refresh(tree)
    return serialize_tree_with_stats(tree, db)


@router.put("/{tree_id}/founders", response_model=TreeResponse)
def set_tree_founders(
    tree_id: int,
    founders_data: TreeFoundersUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore
    founder_ids = [
        founder_id
        for founder_id in [founders_data.founder_person_1_id, founders_data.founder_person_2_id]
        if founder_id is not None
    ]
    validate_founders(tree, founder_ids, db)

    tree.founder_person_1_id = founders_data.founder_person_1_id # type: ignore
    tree.founder_person_2_id = founders_data.founder_person_2_id # type: ignore
    tree.root_person_id = founders_data.founder_person_1_id # type: ignore
    tree.updated_at = datetime.now(UTC).replace(tzinfo=None) # type: ignore
    validate_tree_genealogy(tree, db)
    db.commit()
    db.refresh(tree)
    return serialize_tree_with_stats(tree, db)


@router.get("/{tree_id}/branches", response_model=List[TreeBranchSummary])
def get_tree_branches(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore

    founder_ids = get_founder_ids(tree)
    if not founder_ids:
        return []

    children_map = build_children_map(tree_id, db)
    direct_children_ids = sorted({
        child_id
        for founder_id in founder_ids
        for child_id in children_map.get(founder_id, [])
        if child_id not in founder_ids
    })

    if not direct_children_ids:
        return []

    persons = db.query(Person.id, Person.name).filter(
        Person.tree_id == tree_id,
        Person.id.in_(direct_children_ids)
    ).all()
    person_names = {person_id: name for person_id, name in persons}
    branch_links = db.query(BranchLink).filter(
        BranchLink.tree_id == tree_id,
        BranchLink.root_person_id.in_(direct_children_ids)
    ).all()
    branch_links_by_root = {branch_link.root_person_id: branch_link for branch_link in branch_links}
    stats_by_person_id = get_person_descendant_stats_map(tree, direct_children_ids, children_map)

    summaries: list[TreeBranchSummary] = []
    for child_id in direct_children_ids:
        branch_link = branch_links_by_root.get(child_id)
        branch_stats = stats_by_person_id[child_id]
        summaries.append(
            TreeBranchSummary(
                person_id=child_id,
                name=person_names.get(child_id, "Desconocido"),
                descendants_total=branch_stats.descendants_total or 0,
                branch_link=(
                    TreeBranchSummary.BranchLinkSummary(
                        id=branch_link.id,
                        token=branch_link.token,
                        status=branch_link.status,
                        published_at=branch_link.published_at,
                        locked_at=branch_link.locked_at,
                    ) if branch_link else None
                ),
            )
        )

    return summaries


@router.get("/{tree_id}/export.txt", response_class=PlainTextResponse)
def export_tree_as_text(
    tree_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tree = get_owned_tree_or_404(tree_id, current_user.id, db) # type: ignore

    founder_ids = get_founder_ids(tree)
    if not founder_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Define al menos un fundador antes de exportar el árbol"
        )

    persons = db.query(Person).filter(Person.tree_id == tree_id).all()
    if not persons:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El árbol no tiene personas para exportar"
        )

    people_by_id = {person.id: person for person in persons}
    children_map = build_children_map(tree_id, db)
    tree_stats = get_tree_descendant_stats(tree, children_map)
    export_text = build_tree_export_text(founder_ids, people_by_id, children_map, tree_stats)

    filename = f"{sanitize_export_filename(tree.name)}.txt"
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"'
    }
    return PlainTextResponse(export_text, headers=headers)
