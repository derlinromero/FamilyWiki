from collections import Counter, deque
from dataclasses import dataclass

from app.models.tree import Tree
from app.services.genealogy import get_founder_ids


@dataclass(frozen=True)
class DescendantGenerationCount:
    generation: int
    count: int


@dataclass(frozen=True)
class DescendantStats:
    descendants_total: int | None
    descendants_by_generation: list[DescendantGenerationCount]


def _build_stats_from_roots(
    root_ids: list[int],
    children_by_parent: dict[int, list[int]],
) -> DescendantStats:
    closest_generation_by_person_id: dict[int, int] = {}
    queue = deque((root_id, 0) for root_id in root_ids)

    while queue:
        person_id, generation = queue.popleft()
        current_generation = closest_generation_by_person_id.get(person_id)
        if current_generation is not None and current_generation <= generation:
            continue

        closest_generation_by_person_id[person_id] = generation
        for child_id in children_by_parent.get(person_id, []):
            queue.append((child_id, generation + 1))

    for root_id in root_ids:
        closest_generation_by_person_id.pop(root_id, None)

    generation_counts = Counter(closest_generation_by_person_id.values())
    descendants_by_generation = [
        DescendantGenerationCount(generation=generation, count=generation_counts[generation])
        for generation in sorted(generation_counts)
        if generation > 0 and generation_counts[generation] > 0
    ]

    return DescendantStats(
        descendants_total=sum(generation_counts.values()),
        descendants_by_generation=descendants_by_generation,
    )


def get_tree_descendant_stats(
    tree: Tree,
    children_by_parent: dict[int, list[int]],
) -> DescendantStats:
    founder_ids = get_founder_ids(tree)
    if not founder_ids:
        return DescendantStats(descendants_total=0, descendants_by_generation=[])
    return _build_stats_from_roots(founder_ids, children_by_parent)


def get_person_descendant_stats_map(
    tree: Tree,
    people_ids: list[int],
    children_by_parent: dict[int, list[int]],
) -> dict[int, DescendantStats]:
    founder_ids = get_founder_ids(tree)
    if not founder_ids:
        return {
            person_id: DescendantStats(descendants_total=None, descendants_by_generation=[])
            for person_id in people_ids
        }

    founder_id_set = set(founder_ids)
    tree_stats = get_tree_descendant_stats(tree, children_by_parent)
    nucleus_person_ids = set(founder_ids)
    reachable_descendant_ids = _collect_descendant_ids(founder_ids, children_by_parent)
    nucleus_person_ids.update(reachable_descendant_ids)

    stats_by_person_id: dict[int, DescendantStats] = {}
    for person_id in people_ids:
        if person_id in founder_id_set:
            stats_by_person_id[person_id] = tree_stats
        elif person_id in nucleus_person_ids:
            stats_by_person_id[person_id] = _build_stats_from_roots([person_id], children_by_parent)
        else:
            stats_by_person_id[person_id] = DescendantStats(
                descendants_total=None,
                descendants_by_generation=[],
            )

    return stats_by_person_id


def _collect_descendant_ids(
    root_ids: list[int],
    children_by_parent: dict[int, list[int]],
) -> set[int]:
    descendant_ids: set[int] = set()
    root_id_set = set(root_ids)
    queue = deque(root_ids)
    while queue:
        person_id = queue.popleft()
        for child_id in children_by_parent.get(person_id, []):
            if child_id in root_id_set or child_id in descendant_ids:
                continue
            descendant_ids.add(child_id)
            queue.append(child_id)
    return descendant_ids


def serialize_descendant_stats(stats: DescendantStats) -> dict:
    return {
        "descendants_total": stats.descendants_total,
        "descendants_by_generation": [
            {
                "generation": generation_count.generation,
                "count": generation_count.count,
            }
            for generation_count in stats.descendants_by_generation
        ],
    }
