export const getProgenitorIds = (person) => person?.progenitor_ids || [];

export const MIN_CARD_WIDTH = 176;
export const MAX_CARD_WIDTH = 320;
const CARD_GAP = 88;
const FAMILY_GAP = 96;
const COUPLE_GAP = 80;
const MIN_GENERATION_GAP = 76;
const BASE_CARD_HEIGHT = 114;
const METADATA_LINE_HEIGHT = 16;
const ACTION_HEIGHT = 34;

const getUnionKey = (parentIds) => [...parentIds].sort((a, b) => a - b).join('-');

const getFamilyKey = (parentIds) => getUnionKey(parentIds);

export const estimatePersonNodeWidth = (person) => {
    const nameLength = (person?.name || '').trim().length;
    if (nameLength <= 7) return MIN_CARD_WIDTH;

    return Math.min(MAX_CARD_WIDTH, MIN_CARD_WIDTH + ((nameLength - 7) * 10));
};

const estimatePersonNodeHeight = ({
    person,
    visibleChildrenCount,
    hasNodeActions,
    isDisconnected,
}) => (
    BASE_CARD_HEIGHT
    + (person.birth_date ? METADATA_LINE_HEIGHT : 0)
    + (visibleChildrenCount > 0 ? METADATA_LINE_HEIGHT : 0)
    + (isDisconnected ? METADATA_LINE_HEIGHT : 0)
    + (hasNodeActions ? ACTION_HEIGHT : 0)
);

const comparePeople = (peopleById) => (firstId, secondId) => {
    const first = peopleById[firstId];
    const second = peopleById[secondId];
    const nameComparison = (first?.name || '').localeCompare(second?.name || '', 'es', {
        sensitivity: 'base',
    });

    return nameComparison || firstId - secondId;
};

const compareSiblings = (peopleById) => {
    const compareByName = comparePeople(peopleById);

    return (firstId, secondId) => {
        const firstBirthDate = peopleById[firstId]?.birth_date || '';
        const secondBirthDate = peopleById[secondId]?.birth_date || '';

        if (firstBirthDate && secondBirthDate && firstBirthDate !== secondBirthDate) {
            return firstBirthDate.localeCompare(secondBirthDate);
        }

        if (firstBirthDate && !secondBirthDate) return -1;
        if (!firstBirthDate && secondBirthDate) return 1;

        return compareByName(firstId, secondId);
    };
};

export const buildFamilyGraph = ({
    persons,
    founderIds = [],
    onPersonClick = () => {},
    onAddChildClick = null,
}) => {
    const peopleById = Object.fromEntries(persons.map((person) => [person.id, person]));
    const founderIdSet = new Set(founderIds);
    const sortPersonIds = comparePeople(peopleById);
    const sortSiblingIds = compareSiblings(peopleById);
    const childrenByParent = Object.fromEntries(persons.map((person) => [person.id, []]));

    persons.forEach((person) => {
        getProgenitorIds(person)
            .filter((parentId) => peopleById[parentId])
            .forEach((parentId) => {
                childrenByParent[parentId].push(person.id);
            });
    });
    Object.values(childrenByParent).forEach((childIds) => childIds.sort(sortSiblingIds));

    const descendantIds = new Set();
    const reachableQueue = founderIds.filter((founderId) => peopleById[founderId]);
    while (reachableQueue.length > 0) {
        const currentId = reachableQueue.shift();
        (childrenByParent[currentId] || []).forEach((childId) => {
            if (!descendantIds.has(childId) && !founderIdSet.has(childId)) {
                descendantIds.add(childId);
                reachableQueue.push(childId);
            }
        });
    }

    const isFounderOrDescendant = (personId) => founderIdSet.has(personId) || descendantIds.has(personId);
    const isExternalProgenitor = (personId) => (
        founderIds.length > 0
        && !isFounderOrDescendant(personId)
        && (childrenByParent[personId] || []).some((childId) => descendantIds.has(childId))
    );
    const visiblePersonIds = new Set(
        founderIds.length > 0
            ? persons
                .filter((person) => isFounderOrDescendant(person.id) || !isExternalProgenitor(person.id))
                .map((person) => person.id)
            : persons.map((person) => person.id)
    );
    const visiblePeopleById = Object.fromEntries(
        persons
            .filter((person) => visiblePersonIds.has(person.id))
            .map((person) => [person.id, person])
    );
    const visiblePersonIdList = Object.keys(visiblePeopleById).map(Number).sort(sortPersonIds);
    const visibleChildrenByParent = Object.fromEntries(visiblePersonIdList.map((personId) => [personId, []]));
    const visibleProgenitorCountByPersonId = {};
    const familyGroups = {};
    const childFamilyKey = {};

    visiblePersonIdList.forEach((personId) => {
        const person = peopleById[personId];
        const visibleParentIds = getProgenitorIds(person)
            .filter((parentId) => visiblePersonIds.has(parentId))
            .sort((a, b) => a - b);
        visibleProgenitorCountByPersonId[personId] = visibleParentIds.length;

        visibleParentIds.forEach((parentId) => {
            visibleChildrenByParent[parentId].push(personId);
        });

        if (visibleParentIds.length > 0) {
            const familyKey = getFamilyKey(visibleParentIds);
            if (!familyGroups[familyKey]) {
                familyGroups[familyKey] = {
                    key: familyKey,
                    parentIds: visibleParentIds,
                    childIds: [],
                };
            }
            familyGroups[familyKey].childIds.push(personId);
            childFamilyKey[personId] = familyKey;
        }
    });

    Object.values(familyGroups).forEach((familyGroup) => {
        familyGroup.childIds.sort(sortSiblingIds);
    });
    Object.values(visibleChildrenByParent).forEach((childIds) => childIds.sort(sortSiblingIds));

    const declaredFounderIds = founderIds.filter((founderId) => visiblePeopleById[founderId]);
    const hasFounderPair = declaredFounderIds.length === 2;
    const familyKeysByParent = {};
    Object.values(familyGroups).forEach((familyGroup) => {
        familyGroup.parentIds.forEach((parentId) => {
            if (!familyKeysByParent[parentId]) {
                familyKeysByParent[parentId] = [];
            }
            familyKeysByParent[parentId].push(familyGroup.key);
        });
    });
    Object.entries(familyKeysByParent).forEach(([parentIdValue, familyKeys]) => {
        const parentId = Number(parentIdValue);
        familyKeys.sort((firstKey, secondKey) => {
            const firstGroup = familyGroups[firstKey];
            const secondGroup = familyGroups[secondKey];
            if (firstGroup.parentIds.length !== secondGroup.parentIds.length) {
                return firstGroup.parentIds.length - secondGroup.parentIds.length;
            }

            const firstOtherParent = firstGroup.parentIds.find((id) => id !== parentId) || parentId;
            const secondOtherParent = secondGroup.parentIds.find((id) => id !== parentId) || parentId;
            return sortPersonIds(firstOtherParent, secondOtherParent);
        });
    });

    const personWidthMemo = {};
    const familyWidthMemo = {};
    const nodeWidthByPersonId = Object.fromEntries(
        visiblePersonIdList.map((personId) => [
            personId,
            estimatePersonNodeWidth(visiblePeopleById[personId]),
        ])
    );

    const getNodeWidth = (personId) => nodeWidthByPersonId[personId] || MIN_CARD_WIDTH;
    const getNodeCenterX = (personId) => {
        const position = positionByPersonId[personId];
        return position ? position.x + (position.width || getNodeWidth(personId)) / 2 : 0;
    };

    const getPersonChildFamilyKeys = (personId) => (
        hasFounderPair && founderIdSet.has(personId)
            ? []
            : (familyKeysByParent[personId] || []).filter((familyKey) => childFamilyKey[personId] !== familyKey)
    );

    const getPersonSubtreeWidth = (personId, visited = new Set()) => {
        if (personWidthMemo[personId]) return personWidthMemo[personId];
        const nodeWidth = getNodeWidth(personId);
        if (visited.has(personId)) return nodeWidth;
        visited.add(personId);

        const childFamilyKeys = getPersonChildFamilyKeys(personId);
        if (childFamilyKeys.length === 0) {
            personWidthMemo[personId] = nodeWidth;
            visited.delete(personId);
            return personWidthMemo[personId];
        }

        const childrenWidth = childFamilyKeys.reduce((total, familyKey, index) => (
            total + getFamilySubtreeWidth(familyKey, visited) + (index > 0 ? FAMILY_GAP : 0)
        ), 0);

        personWidthMemo[personId] = Math.max(nodeWidth, childrenWidth);
        visited.delete(personId);
        return personWidthMemo[personId];
    };

    const getFamilySubtreeWidth = (familyKey, visited = new Set()) => {
        if (familyWidthMemo[familyKey]) return familyWidthMemo[familyKey];
        const familyGroup = familyGroups[familyKey];
        if (!familyGroup) return MIN_CARD_WIDTH;

        const parentsWidth = familyGroup.parentIds.length === 2
            ? getNodeWidth(familyGroup.parentIds[0]) + getNodeWidth(familyGroup.parentIds[1]) + COUPLE_GAP
            : getNodeWidth(familyGroup.parentIds[0]);
        const childrenWidth = familyGroup.childIds.reduce((total, childId, index) => (
            total + getPersonSubtreeWidth(childId, visited) + (index > 0 ? CARD_GAP : 0)
        ), 0);

        familyWidthMemo[familyKey] = Math.max(parentsWidth, childrenWidth || MIN_CARD_WIDTH);
        return familyWidthMemo[familyKey];
    };

    const positionByPersonId = {};
    const unionCenterByKey = {};
    const positionedPeople = new Set();
    const positionedFamilies = new Set();
    const generationHeights = [];

    const registerGenerationHeight = (personId, generation) => {
        const person = visiblePeopleById[personId];
        if (!person) return;

        const isDisconnected = founderIds.length > 0
            && !founderIdSet.has(personId)
            && !descendantIds.has(personId);
        const height = estimatePersonNodeHeight({
            person,
            visibleChildrenCount: (visibleChildrenByParent[personId] || []).length,
            hasNodeActions: Boolean(onAddChildClick),
            isDisconnected,
        });

        generationHeights[generation] = Math.max(generationHeights[generation] || 0, height);
    };

    const placePerson = (personId, centerX, generation) => {
        if (!visiblePeopleById[personId]) return;
        const nodeWidth = getNodeWidth(personId);
        if (!positionedPeople.has(personId)) {
            positionByPersonId[personId] = {
                x: centerX - nodeWidth / 2,
                y: generation,
                generation,
                width: nodeWidth,
            };
            registerGenerationHeight(personId, generation);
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
            const sortedParentIds = [...parentIds].sort(sortPersonIds);
            const alreadyPositionedParentId = sortedParentIds.find((parentId) => positionedPeople.has(parentId));
            let firstParentId = sortedParentIds[0];
            let secondParentId = sortedParentIds[1];
            let firstParentWidth = getNodeWidth(firstParentId);
            let secondParentWidth = getNodeWidth(secondParentId);
            let leftCenter = centerX - (secondParentWidth + COUPLE_GAP) / 2;
            let rightCenter = centerX + (firstParentWidth + COUPLE_GAP) / 2;
            let unionCenterX = centerX;

            if (alreadyPositionedParentId) {
                const otherParentId = sortedParentIds.find((parentId) => parentId !== alreadyPositionedParentId);
                const anchorPosition = positionByPersonId[alreadyPositionedParentId];
                const anchorCenter = getNodeCenterX(alreadyPositionedParentId);
                const direction = centerX < anchorCenter ? -1 : 1;
                const anchorWidth = anchorPosition.width || getNodeWidth(alreadyPositionedParentId);
                const otherWidth = getNodeWidth(otherParentId);
                const otherCenter = anchorCenter + direction * ((anchorWidth / 2) + COUPLE_GAP + (otherWidth / 2));

                firstParentId = direction < 0 ? otherParentId : alreadyPositionedParentId;
                secondParentId = direction < 0 ? alreadyPositionedParentId : otherParentId;
                leftCenter = Math.min(anchorCenter, otherCenter);
                rightCenter = Math.max(anchorCenter, otherCenter);
                unionCenterX = (anchorCenter + otherCenter) / 2;
            }

            placePerson(firstParentId, leftCenter, parentGeneration);
            placePerson(secondParentId, rightCenter, parentGeneration);
            unionCenterByKey[familyKey] = {
                x: unionCenterX,
                parentGeneration,
                childGeneration: parentGeneration + 1,
            };
        }

        const totalChildrenWidth = familyGroup.childIds.reduce((total, childId, index) => (
            total + getPersonSubtreeWidth(childId) + (index > 0 ? CARD_GAP : 0)
        ), 0);
        let cursorX = centerX - totalChildrenWidth / 2;

        familyGroup.childIds.forEach((childId) => {
            const childWidth = getPersonSubtreeWidth(childId);
            placePerson(childId, cursorX + childWidth / 2, parentGeneration + 1);
            cursorX += childWidth + CARD_GAP;
        });
    };

    const rootUnits = [];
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

        Object.values(familyGroups)
            .filter((familyGroup) => (
                familyGroup.parentIds.length === 1
                && founderIdSet.has(familyGroup.parentIds[0])
            ))
            .sort((firstGroup, secondGroup) => sortPersonIds(firstGroup.parentIds[0], secondGroup.parentIds[0]))
            .forEach((familyGroup) => rootUnits.push({ type: 'family', key: familyGroup.key }));
    } else if (declaredFounderIds.length === 1) {
        rootUnits.push({ type: 'person', id: declaredFounderIds[0] });
    }

    if (rootUnits.length === 0) {
        visiblePersonIdList
            .filter((personId) => getProgenitorIds(peopleById[personId]).filter((parentId) => visiblePersonIds.has(parentId)).length === 0)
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

    const unpositionedPeople = visiblePersonIdList
        .filter((personId) => !positionedPeople.has(personId))
        .sort(sortPersonIds);
    if (unpositionedPeople.length > 0) {
        const disconnectedGeneration = Math.max(
            0,
            ...Object.values(positionByPersonId).map((position) => position.generation)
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

    const generationOffsets = [];
    generationHeights.forEach((height, generation) => {
        if (generation === 0) {
            generationOffsets[generation] = 0;
            return;
        }

        const previousHeight = generationHeights[generation - 1] || BASE_CARD_HEIGHT;
        generationOffsets[generation] = generationOffsets[generation - 1] + previousHeight + MIN_GENERATION_GAP;
    });

    Object.values(positionByPersonId).forEach((position) => {
        position.y = generationOffsets[position.generation] || 0;
    });

    Object.entries(unionCenterByKey).forEach(([familyKey, unionCenter]) => {
        const parentY = generationOffsets[unionCenter.parentGeneration] || 0;
        const childY = generationOffsets[unionCenter.childGeneration] || (parentY + BASE_CARD_HEIGHT + MIN_GENERATION_GAP);
        const parentHeight = generationHeights[unionCenter.parentGeneration] || BASE_CARD_HEIGHT;
        const availableGap = Math.max(childY - (parentY + parentHeight), MIN_GENERATION_GAP);

        unionCenterByKey[familyKey] = {
            x: unionCenter.x,
            y: parentY + parentHeight + Math.max(36, availableGap / 2),
        };
    });

    const nodes = visiblePersonIdList.map((personId) => {
        const person = peopleById[personId];
        return {
            id: person.id.toString(),
            type: 'person',
            position: positionByPersonId[person.id] || { x: 0, y: 0 },
            data: {
                label: person.name,
                gender: person.gender,
                birth_date: person.birth_date,
                photo_url: person.photo_url,
                generation: positionByPersonId[person.id]?.generation ?? 0,
                width: positionByPersonId[person.id]?.width ?? getNodeWidth(person.id),
                progenitorCount: visibleProgenitorCountByPersonId[person.id] || 0,
                isFounder: founderIdSet.has(person.id),
                isDisconnected: founderIds.length > 0
                    && !founderIdSet.has(person.id)
                    && !descendantIds.has(person.id),
                childrenCount: (visibleChildrenByParent[person.id] || []).length,
                onClick: () => onPersonClick(person),
                onAddChild: onAddChildClick ? () => onAddChildClick(person) : null,
            },
            draggable: false,
            connectable: false,
        };
    });
    const unionNodesByKey = {};
    const edges = [];

    Object.values(familyGroups).forEach((familyGroup) => {
        const parentIds = familyGroup.parentIds.filter((parentId) => positionByPersonId[parentId]);
        const childIds = familyGroup.childIds.filter((childId) => positionByPersonId[childId]);

        if (parentIds.length === 1) {
            const parentCenterX = getNodeCenterX(parentIds[0]);
            const childCenterXs = childIds.map((childId) => getNodeCenterX(childId));
            const familyMinX = Math.min(...childCenterXs);
            const familyMaxX = Math.max(...childCenterXs);
            const familyBarChildIndex = childCenterXs.reduce((closestIndex, childCenterX, childIndex) => (
                Math.abs(childCenterX - parentCenterX) < Math.abs(childCenterXs[closestIndex] - parentCenterX)
                    ? childIndex
                    : closestIndex
            ), 0);

            childIds.forEach((childId, childIndex) => {
                edges.push({
                    id: `edge-${parentIds[0]}-${childId}`,
                    source: parentIds[0].toString(),
                    target: childId.toString(),
                    sourceHandle: 'children',
                    targetHandle: 'parents',
                    type: 'genealogy',
                    data: {
                        role: 'family-child',
                        familyKey: familyGroup.key,
                        siblingCount: childIds.length,
                        siblingIndex: childIndex,
                        drawFamilyBar: childIndex === familyBarChildIndex,
                        familyMinOffsetX: familyMinX - childCenterXs[childIndex],
                        familyMaxOffsetX: familyMaxX - childCenterXs[childIndex],
                    },
                    style: { stroke: '#94a3b8', strokeWidth: 2 },
                });
            });
            return;
        }

        if (parentIds.length === 2) {
            const unionKey = getUnionKey(parentIds);
            const unionId = `union-${unionKey}`;

            if (!unionNodesByKey[unionKey]) {
                const parentPositions = parentIds.map((parentId) => positionByPersonId[parentId]).filter(Boolean);
                const childPosition = positionByPersonId[childIds[0]];
                const averageParentX = parentPositions.length > 0
                    ? parentIds.reduce((sum, parentId) => sum + getNodeCenterX(parentId), 0) / parentPositions.length
                    : childPosition.x + (childPosition.width || MIN_CARD_WIDTH) / 2;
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
                    const parentCenterX = parentPosition ? getNodeCenterX(parentId) : unionCenter.x;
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

            const childCenterXs = childIds.map((childId) => getNodeCenterX(childId));
            const familyMinX = Math.min(...childCenterXs);
            const familyMaxX = Math.max(...childCenterXs);
            const unionCenter = unionCenterByKey[unionKey];
            const familyBarChildIndex = childCenterXs.reduce((closestIndex, childCenterX, childIndex) => (
                Math.abs(childCenterX - unionCenter.x) < Math.abs(childCenterXs[closestIndex] - unionCenter.x)
                    ? childIndex
                    : closestIndex
            ), 0);

            childIds.forEach((childId, childIndex) => {
                edges.push({
                    id: `edge-${unionId}-${childId}`,
                    source: unionId,
                    target: childId.toString(),
                    sourceHandle: 'children',
                    targetHandle: 'parents',
                    type: 'genealogy',
                    data: {
                        role: 'family-child',
                        familyKey: unionKey,
                        siblingCount: childIds.length,
                        siblingIndex: childIndex,
                        drawFamilyBar: childIndex === familyBarChildIndex,
                        familyMinOffsetX: familyMinX - childCenterXs[childIndex],
                        familyMaxOffsetX: familyMaxX - childCenterXs[childIndex],
                    },
                    style: { stroke: '#64748b', strokeWidth: 2 },
                });
            });
        }
    });

    return {
        nodes: [...nodes, ...Object.values(unionNodesByKey)],
        edges,
    };
};
