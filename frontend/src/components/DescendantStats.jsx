import { useId, useState } from 'react';
import {
    formatCompactGenerationSummary,
    formatDescendantTotal,
    formatGenerationCount,
    getDescendantGenerationItems,
    hasDescendantStats,
} from '../utils/descendantStats';
import { getGenerationStyles } from './familyTreeDisplay';
import { getTreeTheme } from '../utils/treeThemes';

const DescendantGenerationChips = ({ items, className = '', itemClassName = '', ...props }) => (
    <div className={`flex flex-wrap justify-center gap-2 ${className}`} {...props}>
        {items.map((item) => (
            <span
                key={item.generation}
                className={`rounded-full border px-3 py-1 font-medium ${getGenerationStyles(item.generation).chip} ${itemClassName}`}
            >
                {formatGenerationCount(item)}
            </span>
        ))}
    </div>
);

export const CompactDescendantStats = ({ statsSource, size = 'default', themeId = null }) => {
    const [showExtraGenerations, setShowExtraGenerations] = useState(false);
    const extraGenerationsId = useId();
    const theme = themeId ? getTreeTheme(themeId) : null;
    const buttonClassName = theme
        ? theme.public.button
        : 'text-violet-700 hover:bg-violet-50 focus:ring-violet-500';

    if (!hasDescendantStats(statsSource)) return null;

    const totalClassName = size === 'large'
        ? 'text-3xl font-bold text-gray-800'
        : 'text-2xl font-bold text-gray-800';
    const visibleChipClassName = size === 'large' ? 'text-base sm:text-lg' : 'text-sm';
    const extraChipClassName = size === 'large' ? 'text-sm sm:text-base' : 'text-xs';

    if (!statsSource.descendants_total) {
        return (
            <p className={size === 'large' ? 'text-base text-gray-500' : 'text-sm text-gray-500'}>
                Sin descendientes registrados
            </p>
        );
    }

    const summary = formatCompactGenerationSummary(statsSource);
    const extraGenerationCount = summary.extraItems.length;

    return (
        <div className="space-y-3">
            <p className={totalClassName}>
                {formatDescendantTotal(statsSource.descendants_total)}
            </p>
            {summary.visibleItems.length > 0 && (
                <DescendantGenerationChips
                    items={summary.visibleItems}
                    itemClassName={visibleChipClassName}
                />
            )}
            {extraGenerationCount > 0 && (
                <div className={`space-y-2 ${showExtraGenerations ? 'pt-2' : ''}`}>
                    {showExtraGenerations && (
                        <DescendantGenerationChips
                            id={extraGenerationsId}
                            items={summary.extraItems}
                            itemClassName={extraChipClassName}
                        />
                    )}
                    <button
                        type="button"
                        aria-expanded={showExtraGenerations}
                        aria-controls={extraGenerationsId}
                        onClick={() => setShowExtraGenerations((isShown) => !isShown)}
                        className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 ${buttonClassName}`}
                    >
                        {showExtraGenerations
                            ? 'Ocultar generaciones'
                            : `Ver ${extraGenerationCount} ${extraGenerationCount === 1 ? 'generación más' : 'generaciones más'}`}
                    </button>
                </div>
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
                        className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-3 py-2 text-lg"
                    >
                        <span className="text-gray-700">{formatGenerationCount(item)}</span>
                    </div>
                ))}
            </div>
        </section>
    );
};
