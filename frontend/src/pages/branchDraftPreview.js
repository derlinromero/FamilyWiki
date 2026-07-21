export const BRANCH_ROOT_VISUAL_ID = -1;

export function buildDraftGraph(draft) {
    const personsByKey = Object.fromEntries(draft.persons.map((person) => [person.local_key, person]));
    const childrenByParent = new Map();
    const parentsByChild = new Map();

    draft.relationships.forEach((relationship) => {
        const parentKey = relationship.parent_key ?? null;
        const nextChildren = childrenByParent.get(parentKey) || [];
        if (personsByKey[relationship.child_key] && !nextChildren.includes(relationship.child_key)) {
            nextChildren.push(relationship.child_key);
            childrenByParent.set(parentKey, nextChildren);
        }

        const nextParents = parentsByChild.get(relationship.child_key) || [];
        nextParents.push(parentKey);
        parentsByChild.set(relationship.child_key, nextParents);
    });

    return { personsByKey, childrenByParent, parentsByChild };
}

export function buildDraftFamilyTreePreview(rootPerson, draft) {
    const localKeyToVisualId = new Map();
    const visualIdToLocalKey = new Map([[BRANCH_ROOT_VISUAL_ID, null]]);

    draft.persons.forEach((person, index) => {
        const visualId = index + 1;
        localKeyToVisualId.set(person.local_key, visualId);
        visualIdToLocalKey.set(visualId, person.local_key);
    });

    const parentsByChild = new Map();
    draft.relationships.forEach((relationship) => {
        if (!localKeyToVisualId.has(relationship.child_key)) return;
        if (relationship.parent_key !== null && !localKeyToVisualId.has(relationship.parent_key)) return;

        const childParents = parentsByChild.get(relationship.child_key) || [];
        const parentVisualId = relationship.parent_key === null
            ? BRANCH_ROOT_VISUAL_ID
            : localKeyToVisualId.get(relationship.parent_key);

        if (!childParents.includes(parentVisualId)) {
            childParents.push(parentVisualId);
        }
        parentsByChild.set(relationship.child_key, childParents);
    });

    const persons = [
        {
            id: BRANCH_ROOT_VISUAL_ID,
            local_key: null,
            name: rootPerson.name,
            gender: rootPerson.gender,
            birth_date: rootPerson.birth_date,
            photo_url: rootPerson.photo_url,
            progenitor_ids: [],
            isBranchRoot: true,
        },
        ...draft.persons.map((person) => ({
            id: localKeyToVisualId.get(person.local_key),
            local_key: person.local_key,
            name: person.name,
            gender: person.gender,
            birth_date: person.birth_date,
            photo_url: person.photo_url,
            progenitor_ids: parentsByChild.get(person.local_key) || [],
        })),
    ];

    return {
        persons,
        founderIds: [BRANCH_ROOT_VISUAL_ID],
        localKeyToVisualId,
        visualIdToLocalKey,
    };
}
