export const PUBLIC_ATTRIBUTION_TEXT = 'Desarrollado con cariño por Derlin Romero';

const VARIANT_CLASS_NAMES = {
    inline: 'inline-flex border-stone-200 bg-white/90 text-stone-700 shadow-sm',
    compact: 'inline-flex border-stone-200 bg-white/90 text-stone-700 shadow-sm px-2.5 py-1 text-[11px]',
    micro: 'inline-flex border-stone-200 bg-white/90 text-stone-500 shadow-sm px-1 py-0.5 text-[8px]',
    floating: 'fixed bottom-5 right-5 z-30 border-white/80 bg-white/85 text-stone-700 shadow-lg shadow-stone-950/10 backdrop-blur',
    overlay: 'absolute bottom-5 left-1/2 z-30 -translate-x-1/2 border-white/80 bg-white/90 text-stone-700 shadow-lg shadow-stone-950/10 backdrop-blur',
};

const PublicAttribution = ({ variant = 'inline', className = '' }) => (
    <div
        className={`rounded-full border font-semibold ${['compact', 'micro'].includes(variant) ? '' : 'px-4 py-2 text-sm'} ${VARIANT_CLASS_NAMES[variant] || VARIANT_CLASS_NAMES.inline} ${className}`}
    >
        {PUBLIC_ATTRIBUTION_TEXT}
    </div>
);

export default PublicAttribution;
