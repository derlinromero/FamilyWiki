import { describe, expect, it } from 'vitest';

import { formatPersonMetadata, getGenerationStyles } from './familyTreeDisplay';
import {
    MAX_CARD_WIDTH,
    MIN_CARD_WIDTH,
    buildFamilyGraph,
    estimatePersonNodeWidth,
} from './familyGraph';

describe('formatPersonMetadata', () => {
    it('shows the gender symbol after the compact birth date', () => {
        expect(formatPersonMetadata({
            birthDate: '1950-01-01',
            genderIcon: '♀',
        })).toBe('Nac. 01/01/1950 · ♀');
    });

    it('shows only the gender symbol when birth date is missing', () => {
        expect(formatPersonMetadata({
            birthDate: null,
            genderIcon: '♂',
        })).toBe('♂');
    });
});

describe('getGenerationStyles', () => {
    it('keeps founders amber and repeats the descendant palette', () => {
        expect(getGenerationStyles(0, true).card).toContain('bg-amber-50');
        expect(getGenerationStyles(1).card).toContain('bg-sky-50');
        expect(getGenerationStyles(1).chip).toContain('bg-sky-50');
        expect(getGenerationStyles(5).card).toContain('bg-orange-50');
        expect(getGenerationStyles(8).card).toContain('bg-sky-50');
        expect(getGenerationStyles(8).chip).toContain('bg-sky-50');
        expect(getGenerationStyles(9).card).toContain('bg-emerald-50');
    });
});

describe('estimatePersonNodeWidth', () => {
    it('keeps short names at the minimum card width', () => {
        expect(estimatePersonNodeWidth({ name: 'Ana' })).toBe(MIN_CARD_WIDTH);
    });

    it('grows medium names before forcing a line break', () => {
        expect(estimatePersonNodeWidth({ name: 'Constancia' })).toBeGreaterThan(MIN_CARD_WIDTH);
    });

    it('allows long names to grow without passing the maximum card width', () => {
        expect(estimatePersonNodeWidth({ name: 'Nombre bastante largo' })).toBeGreaterThan(MIN_CARD_WIDTH);
        expect(estimatePersonNodeWidth({ name: 'A'.repeat(80) })).toBe(MAX_CARD_WIDTH);
    });
});

describe('buildFamilyGraph', () => {
    it('creates one reusable union node for children with the same two progenitors', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Marta', gender: 'female', progenitor_ids: [2, 1] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const personNodes = graph.nodes.filter((node) => node.type === 'person');
        const unionNodes = graph.nodes.filter((node) => node.type === 'union');

        expect(personNodes).toHaveLength(4);
        expect(unionNodes).toHaveLength(1);
        expect(unionNodes[0].id).toBe('union-1-2');
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ source: '1', target: 'union-1-2' }),
                expect.objectContaining({ source: '2', target: 'union-1-2' }),
                expect.objectContaining({ source: 'union-1-2', target: '3' }),
                expect.objectContaining({ source: 'union-1-2', target: '4' }),
            ])
        );
    });

    it('marks only one two-parent child edge as the shared family bar', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Marta', gender: 'female', progenitor_ids: [1, 2] },
            { id: 5, name: 'Nora', gender: 'female', progenitor_ids: [1, 2] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const familyChildEdges = graph.edges
            .filter((edge) => edge.source === 'union-1-2' && edge.data?.role === 'family-child')
            .sort((first, second) => first.data.siblingIndex - second.data.siblingIndex);

        expect(familyChildEdges).toHaveLength(3);
        expect(familyChildEdges.map((edge) => edge.data.drawFamilyBar)).toEqual([false, true, false]);
        familyChildEdges.forEach((edge) => {
            expect(edge.data.familyKey).toBe('1-2');
            expect(edge.data.siblingCount).toBe(3);
            expect(edge.data.familyMinOffsetX).toBeLessThanOrEqual(0);
            expect(edge.data.familyMaxOffsetX).toBeGreaterThanOrEqual(0);
        });
    });

    it('positions the invisible union node around the calculated family center', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const unionNode = graph.nodes.find((node) => node.id === 'union-1-2');
        const anaNode = graph.nodes.find((node) => node.id === '1');
        const luisNode = graph.nodes.find((node) => node.id === '2');
        const getCenterX = (node) => node.position.x + node.data.width / 2;
        const parentCenterX = (getCenterX(anaNode) + getCenterX(luisNode)) / 2;

        expect(unionNode.position.x).toBe(parentCenterX);
    });

    it('uses a direct edge when a person has one progenitor', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Carlos', gender: 'male', progenitor_ids: [1] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1] });

        expect(graph.nodes.filter((node) => node.type === 'union')).toHaveLength(0);
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ source: '1', target: '2' }),
            ])
        );
    });

    it('uses a shared family bar for one progenitor with several children', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Carlos', gender: 'male', progenitor_ids: [1] },
            { id: 3, name: 'Maria', gender: 'female', progenitor_ids: [1] },
            { id: 4, name: 'Nora', gender: 'female', progenitor_ids: [1] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1] });
        const familyChildEdges = graph.edges
            .filter((edge) => edge.source === '1' && edge.data?.role === 'family-child')
            .sort((first, second) => first.data.siblingIndex - second.data.siblingIndex);

        expect(familyChildEdges).toHaveLength(3);
        expect(familyChildEdges.map((edge) => edge.data.drawFamilyBar)).toEqual([false, true, false]);
        familyChildEdges.forEach((edge) => {
            expect(edge.data.familyKey).toBe('1');
            expect(edge.data.siblingCount).toBe(3);
            expect(edge.data.familyMinOffsetX).toBeLessThanOrEqual(0);
            expect(edge.data.familyMaxOffsetX).toBeGreaterThanOrEqual(0);
        });
    });

    it('centers an only child below their progenitor', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Carlos', gender: 'male', progenitor_ids: [1] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1] });
        const anaNode = graph.nodes.find((node) => node.id === '1');
        const carlosNode = graph.nodes.find((node) => node.id === '2');

        expect(carlosNode.position.x).toBe(anaNode.position.x);
    });

    it('reserves more vertical space when nodes render admin actions', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', birth_date: '1950-01-01', progenitor_ids: [] },
            { id: 2, name: 'Carlos', gender: 'male', birth_date: '1980-01-01', progenitor_ids: [1] },
        ];

        const readOnlyGraph = buildFamilyGraph({ persons, founderIds: [1] });
        const adminGraph = buildFamilyGraph({ persons, founderIds: [1], onAddChildClick: () => {} });
        const readOnlyChild = readOnlyGraph.nodes.find((node) => node.id === '2');
        const adminChild = adminGraph.nodes.find((node) => node.id === '2');

        expect(adminChild.position.y).toBeGreaterThan(readOnlyChild.position.y);
    });

    it('keeps grandchildren centered under their own branch', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Maria', gender: 'female', progenitor_ids: [1, 2] },
            { id: 5, name: 'Perla', gender: 'female', progenitor_ids: [3] },
            { id: 6, name: 'Victoria', gender: 'female', progenitor_ids: [4] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const carlosNode = graph.nodes.find((node) => node.id === '3');
        const mariaNode = graph.nodes.find((node) => node.id === '4');
        const perlaNode = graph.nodes.find((node) => node.id === '5');
        const victoriaNode = graph.nodes.find((node) => node.id === '6');
        const getCenterX = (node) => node.position.x + node.data.width / 2;

        expect(getCenterX(perlaNode)).toBe(getCenterX(carlosNode));
        expect(getCenterX(victoriaNode)).toBe(getCenterX(mariaNode));
    });

    it('adds founder-based generations to person nodes', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Perla', gender: 'female', progenitor_ids: [3] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });

        expect(graph.nodes.find((node) => node.id === '1').data.generation).toBe(0);
        expect(graph.nodes.find((node) => node.id === '2').data.generation).toBe(0);
        expect(graph.nodes.find((node) => node.id === '3').data.generation).toBe(1);
        expect(graph.nodes.find((node) => node.id === '4').data.generation).toBe(2);
    });

    it('orders siblings from oldest to youngest and then by name', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Zoe', gender: 'female', birth_date: '1980-01-01', progenitor_ids: [1, 2] },
            { id: 4, name: 'Carlos', gender: 'male', birth_date: '1975-01-01', progenitor_ids: [1, 2] },
            { id: 5, name: 'Bea', gender: 'female', birth_date: '1980-01-01', progenitor_ids: [1, 2] },
            { id: 6, name: 'Mateo', gender: 'male', progenitor_ids: [1, 2] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const childNodes = ['3', '4', '5', '6']
            .map((id) => graph.nodes.find((node) => node.id === id))
            .sort((first, second) => first.position.x - second.position.x);

        expect(childNodes.map((node) => node.data.label)).toEqual([
            'Carlos',
            'Bea',
            'Zoe',
            'Mateo',
        ]);
    });

    it('spaces mixed founder-pair and single-founder child groups without overlap', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos Editado', gender: 'male', progenitor_ids: [2] },
            { id: 4, name: 'Carlos 2', gender: 'male', progenitor_ids: [1, 2] },
            { id: 5, name: 'Mateo', gender: 'male', progenitor_ids: [3] },
            { id: 6, name: 'Nora', gender: 'female', progenitor_ids: [3] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const carlosNode = graph.nodes.find((node) => node.id === '3');
        const carlos2Node = graph.nodes.find((node) => node.id === '4');
        const horizontalDistance = Math.abs(carlosNode.position.x - carlos2Node.position.x);

        expect(horizontalDistance).toBeGreaterThanOrEqual(264);
    });

    it('spaces long-name siblings using their dynamic card widths', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'NombreDePersonaMuyLargoUno', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'NombreDePersonaMuyLargoDos', gender: 'female', progenitor_ids: [1, 2] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const [firstChild, secondChild] = ['3', '4']
            .map((id) => graph.nodes.find((node) => node.id === id))
            .sort((first, second) => first.position.x - second.position.x);
        const firstRightEdge = firstChild.position.x + firstChild.data.width;
        const gap = secondChild.position.x - firstRightEdge;

        expect(firstChild.data.width).toBeGreaterThan(MIN_CARD_WIDTH);
        expect(secondChild.data.width).toBeGreaterThan(MIN_CARD_WIDTH);
        expect(gap).toBeGreaterThanOrEqual(88);
    });

    it('hides an external progenitor and connects the child to the visible parent', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Sofia', gender: 'female', progenitor_ids: [] },
            { id: 5, name: 'Nora', gender: 'female', progenitor_ids: [3, 4] },
            { id: 6, name: 'Jimena', gender: 'female', progenitor_ids: [1, 2] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const personNodeIds = graph.nodes.filter((node) => node.type === 'person').map((node) => node.id);

        expect(personNodeIds).not.toContain('4');
        expect(personNodeIds).toContain('5');
        expect(graph.nodes.find((node) => node.id === '5').data.progenitorCount).toBe(1);
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ source: '3', target: '5' }),
            ])
        );
        expect(graph.edges).not.toEqual(
            expect.arrayContaining([
                expect.objectContaining({ target: 'union-3-4' }),
            ])
        );
    });

    it('groups hidden-external children and single-parent children under the visible parent', () => {
        const persons = [
            { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
            { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
            { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
            { id: 4, name: 'Sofia', gender: 'female', progenitor_ids: [] },
            { id: 5, name: 'Nora', gender: 'female', progenitor_ids: [3, 4] },
            { id: 6, name: 'Laura', gender: 'female', progenitor_ids: [] },
            { id: 7, name: 'Mateo', gender: 'male', progenitor_ids: [3, 6] },
            { id: 8, name: 'Diego', gender: 'male', progenitor_ids: [3] },
        ];

        const graph = buildFamilyGraph({ persons, founderIds: [1, 2] });
        const personNodeIds = graph.nodes.filter((node) => node.type === 'person').map((node) => node.id);
        const childXs = ['5', '7', '8']
            .map((id) => graph.nodes.find((node) => node.id === id).position.x)
            .sort((a, b) => a - b);

        expect(personNodeIds).not.toContain('4');
        expect(personNodeIds).not.toContain('6');
        expect(childXs[1] - childXs[0]).toBeGreaterThanOrEqual(264);
        expect(childXs[2] - childXs[1]).toBeGreaterThanOrEqual(264);
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ source: '3', target: '5' }),
                expect.objectContaining({ source: '3', target: '7' }),
                expect.objectContaining({ source: '3', target: '8' }),
            ])
        );
        expect(graph.edges).not.toEqual(
            expect.arrayContaining([
                expect.objectContaining({ target: 'union-3-4' }),
                expect.objectContaining({ target: 'union-3-6' }),
            ])
        );
    });
});
