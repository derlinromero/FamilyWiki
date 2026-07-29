export const PUBLIC_ATTRIBUTION_TEXT = 'Desarrollado con cariño por Derlin Romero';

const VARIANT_CLASS_NAMES = {
    inline: 'inline-flex border-stone-200 bg-white/90 text-stone-700 shadow-sm',
    floating: 'fixed bottom-5 right-5 z-30 border-white/80 bg-white/85 text-stone-700 shadow-lg shadow-stone-950/10 backdrop-blur',
    overlay: 'absolute bottom-5 left-1/2 z-30 -translate-x-1/2 border-white/80 bg-white/90 text-stone-700 shadow-lg shadow-stone-950/10 backdrop-blur',
};

const PublicAttribution = ({ variant = 'inline', className = '' }) => (
    <div
        className={`rounded-full border px-4 py-2 text-sm font-semibold ${VARIANT_CLASS_NAMES[variant] || VARIANT_CLASS_NAMES.inline} ${className}`}
    >
        {PUBLIC_ATTRIBUTION_TEXT}
    </div>
);

export default PublicAttribution;
