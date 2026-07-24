export const getGenerationLabel = (generation, count) => {
    if (generation === 1) return count === 1 ? 'hijo' : 'hijos';
    if (generation === 2) return count === 1 ? 'nieto' : 'nietos';
    if (generation === 3) return count === 1 ? 'bisnieto' : 'bisnietos';
    if (generation === 4) return count === 1 ? 'tataranieto' : 'tataranietos';
    if (generation === 5) return count === 1 ? 'chozno' : 'choznos';
    return `${generation}ta generación`;
};

export const formatDescendantTotal = (total) => (
    total === 1 ? '1 descendiente' : `${total} descendientes`
);

export const hasDescendantStats = (statsSource) => (
    statsSource?.descendants_total !== null
    && statsSource?.descendants_total !== undefined
);

export const getDescendantGenerationItems = (statsSource) => (
    statsSource?.descendants_by_generation || []
).filter((item) => item.count > 0);

export const formatGenerationCount = ({ generation, count }) => (
    generation <= 5
        ? `${count} ${getGenerationLabel(generation, count)}`
        : `${getGenerationLabel(generation, count)}: ${count}`
);

export const formatCompactGenerationSummary = (statsSource, maxItems = 3) => {
    const items = getDescendantGenerationItems(statsSource);
    const visibleItems = items.slice(0, maxItems).map(formatGenerationCount);
    const hiddenCount = Math.max(0, items.length - visibleItems.length);

    return {
        visibleText: visibleItems.join(' · '),
        hiddenText: hiddenCount > 0 ? `+${hiddenCount} generaciones más` : '',
    };
};
