import { describe, expect, it } from 'vitest';

import { formatCompactGenerationSummary } from './descendantStats';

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
});
