import { describe, expect, it } from 'vitest';

import { formatCompactGenerationSummary, getDescendantGenerationItems } from './descendantStats';

describe('descendantStats', () => {
    it('shows every generation with descendants in compact summaries', () => {
        const summary = formatCompactGenerationSummary({
            descendants_total: 12,
            descendants_by_generation: [
                { generation: 1, count: 1 },
                { generation: 2, count: 3 },
                { generation: 3, count: 5 },
                { generation: 4, count: 2 },
                { generation: 5, count: 1 },
            ],
        });

        expect(summary.visibleText).toBe('1 hijo · 3 nietos · 5 bisnietos · 2 tataranietos · 1 chozno');
        expect(summary.hiddenText).toBe('');
    });

    it('keeps generations after choznos in the extra summary', () => {
        const summary = formatCompactGenerationSummary({
            descendants_total: 14,
            descendants_by_generation: [
                { generation: 1, count: 8 },
                { generation: 2, count: 0 },
                { generation: 5, count: 1 },
                { generation: 6, count: 1 },
                { generation: 7, count: 1 },
            ],
        });

        expect(summary.visibleItems.map((item) => item.generation)).toEqual([1, 5]);
        expect(summary.extraItems.map((item) => item.generation)).toEqual([6, 7]);
        expect(summary.visibleText).toBe('8 hijos · 1 chozno');
        expect(summary.hiddenText).toBe('6ta generación: 1 · 7ta generación: 1');
    });

    it('filters out generations without descendants', () => {
        expect(getDescendantGenerationItems({
            descendants_by_generation: [
                { generation: 1, count: 0 },
                { generation: 2, count: 3 },
                { generation: 6, count: 0 },
            ],
        })).toEqual([{ generation: 2, count: 3 }]);
    });
});
