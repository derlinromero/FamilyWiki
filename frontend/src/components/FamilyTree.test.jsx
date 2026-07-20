import { describe, expect, it } from 'vitest';

import { buildFamilyGraph } from './familyGraph';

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

        expect(perlaNode.position.x).toBe(carlosNode.position.x);
        expect(victoriaNode.position.x).toBe(mariaNode.position.x);
    });
});
