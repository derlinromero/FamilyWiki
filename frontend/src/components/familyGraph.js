export const getProgenitorIds = (person) => person?.progenitor_ids || [];

const CARD_WIDTH = 176;
const CARD_GAP = 88;
const FAMILY_GAP = 96;
const COUPLE_GAP = 80;
const VERTICAL_SPACING = 190;

const getUnionKey = (parentIds) => [...parentIds].sort((a, b) => a - b).join('-');

const getFamilyKey = (parentIds) => getUnionKey(parentIds);

const comparePeople = (peopleById) => (firstId, secondId) => {
    const first = peopleById[firstId];
    const second = peopleById[secondId];
    const nameComparison = (first?.name || '').localeCompare(second?.name || '', 'es', {
        sensitivity: 'base',
    });

    return nameComparison || firstId - secondId;
};

export const buildFamilyGraph = ({ persons, founderIds = [], onPersonClick = () => {} }) => {
    const peopleById = Object.fromEntries(persons.map((person) => [person.id, person]));
    const founderIdSet = new Set(founderIds);
    const personIds = persons.map((person) => person.id);
    const sortPersonIds = comparePeople(peopleById);
    const childrenByParent = Object.fromEntries(persons.map((person) => [person.id, []]));
    const familyGroups = {};
    const childFamilyKey = {};

    persons.forEach((person) => {
        const parentIds = getProgenitorIds(person).filter((parentId) => peopleById[parentId]);
        parentIds.forEach((parentId) => {
            if (!childrenByParent[parentId]) {
                childrenByParent[parentId] = [];
            }
            childrenByParent[parentId].push(person.id);
        });

        if (parentIds.length > 0) {
            const familyKey = getFamilyKey(parentIds);
            if (!familyGroups[familyKey]) {
                familyGroups[familyKey] = {
                    key: familyKey,
                    parentIds: [...parentIds].sort((a, b) => a - b),
                    childIds: [],
                };
            }
            familyGroups[familyKey].childIds.push(person.id);
            childFamilyKey[person.id] = familyKey;
        }
    });

    Object.values(familyGroups).forEach((familyGroup) => {
        familyGroup.childIds.sort(sortPersonIds);
    });
    Object.values(childrenByParent).forEach((childIds) => childIds.sort(sortPersonIds));

    const familyKeysByParent = {};
    Object.values(familyGroups).forEach((familyGroup) => {
        familyGroup.parentIds.forEach((parentId) => {
            if (!familyKeysByParent[parentId]) {
                familyKeysByParent[parentId] = [];
            }
            familyKeysByParent[parentId].push(familyGroup.key);
        });
    });
    Object.values(familyKeysByParent).forEach((familyKeys) => {
        familyKeys.sort((firstKey, secondKey) => {
            const firstOtherParent = familyGroups[firstKey].parentIds.find((parentId) => !familyGroups[secondKey].parentIds.includes(parentId));
            const secondOtherParent = familyGroups[secondKey].parentIds.find((parentId) => !familyGroups[firstKey].parentIds.includes(parentId));
            return sortPersonIds(firstOtherParent || familyGroups[firstKey].parentIds[0], secondOtherParent || familyGroups[secondKey].parentIds[0]);
        });
    });

    const personWidthMemo = {};
    const familyWidthMemo = {};

    const getPersonChildFamilyKeys = (personId) => (
        (familyKeysByParent[personId] || []).filter((familyKey) => childFamilyKey[personId] !== familyKey)
    );

    const getPersonSubtreeWidth = (personId, visited = new Set()) => {
        if (personWidthMemo[personId]) return personWidthMemo[personId];
        if (visited.has(personId)) return CARD_WIDTH;
        visited.add(personId);

        const childFamilyKeys = getPersonChildFamilyKeys(personId);
        if (childFamilyKeys.length === 0) {
            personWidthMemo[personId] = CARD_WIDTH;
            visited.delete(personId);
            return personWidthMemo[personId];
        }

        const childrenWidth = childFamilyKeys.reduce((total, familyKey, index) => (
            total + getFamilySubtreeWidth(familyKey, visited) + (index > 0 ? FAMILY_GAP : 0)
        ), 0);

        personWidthMemo[personId] = Math.max(CARD_WIDTH, childrenWidth);
        visited.delete(personId);
        return personWidthMemo[personId];
    };

    const getFamilySubtreeWidth = (familyKey, visited = new Set()) => {
        if (familyWidthMemo[familyKey]) return familyWidthMemo[familyKey];
        const familyGroup = familyGroups[familyKey];
        if (!familyGroup) return CARD_WIDTH;

        const parentsWidth = familyGroup.parentIds.length === 2
            ? (CARD_WIDTH * 2) + COUPLE_GAP
            : CARD_WIDTH;
        const childIds = familyGroup.childIds;

        if (childIds.length === 0) {
            familyWidthMemo[familyKey] = parentsWidth;
            return familyWidthMemo[familyKey];
        }

        const childrenWidth = childIds.reduce((total, childId, index) => (
            total + getPersonSubtreeWidth(childId, visited) + (index > 0 ? CARD_GAP : 0)
        ), 0);

        familyWidthMemo[familyKey] = Math.max(parentsWidth, childrenWidth);
        return familyWidthMemo[familyKey];
    };

    const positionByPersonId = {};
    const unionCenterByKey = {};
    const positionedPeople = new Set();
    const positionedFamilies = new Set();

    const placePerson = (personId, centerX, generation) => {
        if (!peopleById[personId]) return;
        if (!positionedPeople.has(personId)) {
            positionByPersonId[personId] = {
                x: centerX - CARD_WIDTH / 2,
                y: generation * VERTICAL_SPACING,
            };
            positionedPeople.add(personId);
        }

        const childFamilyKeys = getPersonChildFamilyKeys(personId);
        if (childFamilyKeys.length === 0) return;

        const totalWidth = childFamilyKeys.reduce((total, familyKey, index) => (
            total + getFamilySubtreeWidth(familyKey) + (index > 0 ? FAMILY_GAP : 0)
        ), 0);
        let cursorX = centerX - totalWidth / 2;

        childFamilyKeys.forEach((familyKey) => {
            const familyWidth = getFamilySubtreeWidth(familyKey);
            placeFamily(familyKey, cursorX + familyWidth / 2, generation);
            cursorX += familyWidth + FAMILY_GAP;
        });
    };

    const placeFamily = (familyKey, centerX, parentGeneration) => {
        const familyGroup = familyGroups[familyKey];
        if (!familyGroup || positionedFamilies.has(familyKey)) return;

        positionedFamilies.add(familyKey);
        const parentIds = familyGroup.parentIds;
        if (parentIds.length === 1) {
            placePerson(parentIds[0], centerX, parentGeneration);
        }

        if (parentIds.length === 2) {
            const [firstParentId, secondParentId] = parentIds.sort(sortPersonIds);
            const leftCenter = centerX - (CARD_WIDTH + COUPLE_GAP) / 2;
            const rightCenter = centerX + (CARD_WIDTH + COUPLE_GAP) / 2;

            placePerson(firstParentId, leftCenter, parentGeneration);
            placePerson(secondParentId, rightCenter, parentGeneration);
            unionCenterByKey[familyKey] = {
                x: centerX,
                y: (parentGeneration + 1) * VERTICAL_SPACING - 78,
            };
        }

        const childIds = familyGroup.childIds;
        if (childIds.length === 0) return;

        const totalChildrenWidth = childIds.reduce((total, childId, index) => (
            total + getPersonSubtreeWidth(childId) + (index > 0 ? CARD_GAP : 0)
        ), 0);
        let cursorX = centerX - totalChildrenWidth / 2;

        childIds.forEach((childId) => {
            const childWidth = getPersonSubtreeWidth(childId);
            placePerson(childId, cursorX + childWidth / 2, parentGeneration + 1);
            cursorX += childWidth + CARD_GAP;
        });
    };

    const rootUnits = [];
    const declaredFounderIds = founderIds.filter((founderId) => peopleById[founderId]);
    if (declaredFounderIds.length === 2) {
        const founderFamilyKey = getFamilyKey(declaredFounderIds);
        if (!familyGroups[founderFamilyKey]) {
            familyGroups[founderFamilyKey] = {
                key: founderFamilyKey,
                parentIds: [...declaredFounderIds].sort((a, b) => a - b),
                childIds: [],
            };
        }
        rootUnits.push({ type: 'family', key: founderFamilyKey });
    } else if (declaredFounderIds.length === 1) {
        rootUnits.push({ type: 'person', id: declaredFounderIds[0] });
    }

    if (rootUnits.length === 0) {
        personIds
            .filter((personId) => getProgenitorIds(peopleById[personId]).length === 0)
            .sort(sortPersonIds)
            .forEach((personId) => rootUnits.push({ type: 'person', id: personId }));
    }

    const getRootUnitWidth = (rootUnit) => (
        rootUnit.type === 'family'
            ? getFamilySubtreeWidth(rootUnit.key)
            : getPersonSubtreeWidth(rootUnit.id)
    );
    const totalRootWidth = rootUnits.reduce((total, rootUnit, index) => (
        total + getRootUnitWidth(rootUnit) + (index > 0 ? FAMILY_GAP : 0)
    ), 0);
    let rootCursorX = -totalRootWidth / 2;

    rootUnits.forEach((rootUnit) => {
        const rootWidth = getRootUnitWidth(rootUnit);
        if (rootUnit.type === 'family') {
            placeFamily(rootUnit.key, rootCursorX + rootWidth / 2, 0);
        } else {
            placePerson(rootUnit.id, rootCursorX + rootWidth / 2, 0);
        }
        rootCursorX += rootWidth + FAMILY_GAP;
    });

    const unpositionedPeople = personIds
        .filter((personId) => !positionedPeople.has(personId))
        .sort(sortPersonIds);
    if (unpositionedPeople.length > 0) {
        const disconnectedGeneration = Math.max(
            0,
            ...Object.values(positionByPersonId).map((position) => position.y / VERTICAL_SPACING)
        ) + 1;
        let disconnectedCursorX = -(
            unpositionedPeople.reduce((total, personId, index) => (
                total + getPersonSubtreeWidth(personId) + (index > 0 ? FAMILY_GAP : 0)
            ), 0) / 2
        );

        unpositionedPeople.forEach((personId) => {
            const personWidth = getPersonSubtreeWidth(personId);
            placePerson(personId, disconnectedCursorX + personWidth / 2, disconnectedGeneration);
            disconnectedCursorX += personWidth + FAMILY_GAP;
        });
    }

    const nodes = persons.map((person) => ({
        id: person.id.toString(),
        type: 'person',
        position: positionByPersonId[person.id] || { x: 0, y: 0 },
        data: {
            label: person.name,
            gender: person.gender,
            birth_date: person.birth_date,
            photo_url: person.photo_url,
            isFounder: founderIdSet.has(person.id),
            progenitorCount: getProgenitorIds(person).length,
            childrenCount: (childrenByParent[person.id] || []).length,
            onClick: () => onPersonClick(person),
        },
        draggable: false,
        connectable: false,
    }));
    const unionNodesByKey = {};
    const edges = [];

    persons.forEach((person) => {
        const parentIds = getProgenitorIds(person).filter((parentId) => peopleById[parentId]);

        if (parentIds.length === 1) {
            edges.push({
                id: `edge-${parentIds[0]}-${person.id}`,
                source: parentIds[0].toString(),
                target: person.id.toString(),
                sourceHandle: 'children',
                targetHandle: 'parents',
                type: 'genealogy',
                style: { stroke: '#94a3b8', strokeWidth: 2 },
            });
            return;
        }

        if (parentIds.length === 2) {
            const unionKey = getUnionKey(parentIds);
            const unionId = `union-${unionKey}`;

            if (!unionNodesByKey[unionKey]) {
                const parentPositions = parentIds.map((parentId) => positionByPersonId[parentId]).filter(Boolean);
                const childPosition = positionByPersonId[person.id];
                const averageParentX = parentPositions.length > 0
                    ? parentPositions.reduce((sum, position) => sum + position.x + CARD_WIDTH / 2, 0) / parentPositions.length
                    : childPosition.x + CARD_WIDTH / 2;
                const unionCenter = unionCenterByKey[unionKey] || {
                    x: averageParentX,
                    y: childPosition.y - 78,
                };

                unionNodesByKey[unionKey] = {
                    id: unionId,
                    type: 'union',
                    position: { x: unionCenter.x, y: unionCenter.y },
                    data: {},
                    selectable: false,
                    draggable: false,
                    connectable: false,
                };

                parentIds.forEach((parentId) => {
                    const parentPosition = positionByPersonId[parentId];
                    const parentCenterX = parentPosition ? parentPosition.x + CARD_WIDTH / 2 : unionCenter.x;
                    const sourceHandle = parentCenterX < unionCenter.x ? 'spouse-right' : 'spouse-left';

                    edges.push({
                        id: `edge-${parentId}-${unionId}`,
                        source: parentId.toString(),
                        target: unionId,
                        sourceHandle,
                        targetHandle: 'parents',
                        type: 'genealogy',
                        data: { role: 'partner' },
                        style: { stroke: '#64748b', strokeWidth: 2 },
                    });
                });
            }

            edges.push({
                id: `edge-${unionId}-${person.id}`,
                source: unionId,
                target: person.id.toString(),
                sourceHandle: 'children',
                targetHandle: 'parents',
                type: 'genealogy',
                data: { role: 'family-child' },
                style: { stroke: '#64748b', strokeWidth: 2 },
            });
        }
    });

    return {
        nodes: [...nodes, ...Object.values(unionNodesByKey)],
        edges,
    };
};
