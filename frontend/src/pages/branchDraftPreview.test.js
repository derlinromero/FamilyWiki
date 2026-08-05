import { describe, expect, it } from 'vitest';

import { BRANCH_ROOT_VISUAL_ID, buildDraftFamilyTreePreview } from './branchDraftPreview';

describe('buildDraftFamilyTreePreview', () => {
    it('creates a visual root when the draft is empty', () => {
        const preview = buildDraftFamilyTreePreview(
            { id: 20, name: 'Carlos Pérez', gender: 'male' },
            { persons: [], relationships: [] }
        );

        expect(preview.founderIds).toEqual([BRANCH_ROOT_VISUAL_ID]);
        expect(preview.persons).toEqual([
            expect.objectContaining({
                id: BRANCH_ROOT_VISUAL_ID,
                local_key: null,
                name: 'Carlos Pérez',
                gender: 'male',
                progenitor_ids: [],
                isBranchRoot: true,
            }),
        ]);
    });

    it('maps a direct child of the branch root to the synthetic root progenitor', () => {
        const preview = buildDraftFamilyTreePreview(
            { id: 20, name: 'Carlos Pérez', gender: 'male' },
            {
                persons: [{ local_key: 'child-1', name: 'Ana Pérez', gender: 'female' }],
                relationships: [{ parent_key: null, child_key: 'child-1' }],
            }
        );

        const child = preview.persons.find((person) => person.local_key === 'child-1');

        expect(child).toEqual(
            expect.objectContaining({
                id: 1,
                name: 'Ana Pérez',
                progenitor_ids: [BRANCH_ROOT_VISUAL_ID],
            })
        );
        expect(preview.visualIdToLocalKey.get(1)).toBe('child-1');
    });

    it('derives two progenitors from draft relationships without duplicating the relation', () => {
        const preview = buildDraftFamilyTreePreview(
            { id: 20, name: 'Carlos Pérez', gender: 'male' },
            {
                persons: [
                    { local_key: 'parent-2', name: 'Ana Pérez', gender: 'female' },
                    { local_key: 'child-1', name: 'Sofía Pérez', gender: 'female' },
                ],
                relationships: [
                    { parent_key: null, child_key: 'parent-2' },
                    { parent_key: null, child_key: 'child-1' },
                    { parent_key: null, child_key: 'child-1' },
                    { parent_key: 'parent-2', child_key: 'child-1' },
                ],
            }
        );

        const child = preview.persons.find((person) => person.local_key === 'child-1');

        expect(child.progenitor_ids).toEqual([BRANCH_ROOT_VISUAL_ID, 1]);
    });

    it('keeps draft birth date and photo fields ready for later phases', () => {
        const preview = buildDraftFamilyTreePreview(
            { id: 20, name: 'Carlos Pérez', gender: 'male' },
            {
                persons: [
                    {
                        local_key: 'child-1',
                        name: 'Ana Pérez',
                        gender: 'female',
                        birth_date: '1990-05-10',
                        photo_url: 'https://example.com/ana.png',
                    },
                ],
                relationships: [{ parent_key: null, child_key: 'child-1' }],
            }
        );

        expect(preview.persons.find((person) => person.local_key === 'child-1')).toEqual(
            expect.objectContaining({
                birth_date: '1990-05-10',
                photo_url: 'https://example.com/ana.png',
            })
        );
    });
});
