import {
    formatCompactGenerationSummary,
    formatDescendantTotal,
    formatGenerationCount,
    getDescendantGenerationItems,
    hasDescendantStats,
} from '../utils/descendantStats';

export const CompactDescendantStats = ({ statsSource }) => {
    if (!hasDescendantStats(statsSource)) return null;

    if (!statsSource.descendants_total) {
        return <p className="text-sm text-gray-500">Sin descendientes registrados</p>;
    }

    const summary = formatCompactGenerationSummary(statsSource);

    return (
        <div className="space-y-1">
            <p className="text-2xl font-bold text-gray-800">
                {formatDescendantTotal(statsSource.descendants_total)}
            </p>
            {summary.visibleText && (
                <p className="text-sm text-gray-600">{summary.visibleText}</p>
            )}
            {summary.hiddenText && (
                <p className="text-xs font-medium text-gray-500">{summary.hiddenText}</p>
            )}
        </div>
    );
};

export const DetailedDescendantStats = ({ statsSource, title = 'Descendencia' }) => {
    if (!hasDescendantStats(statsSource)) return null;

    if (!statsSource.descendants_total) {
        return (
            <section className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <p className="text-sm text-gray-500">Sin descendientes registrados</p>
            </section>
        );
    }

    return (
        <section className="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <p className="text-sm font-medium text-gray-700">{title}</p>
            <p className="mt-2 text-xl font-bold text-gray-900">
                {formatDescendantTotal(statsSource.descendants_total)}
            </p>
            <div className="mt-3 space-y-1.5">
                {getDescendantGenerationItems(statsSource).map((item) => (
                    <div
                        key={item.generation}
                        className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
                    >
                        <span className="text-gray-700">{formatGenerationCount(item)}</span>
                    </div>
                ))}
            </div>
        </section>
    );
};
