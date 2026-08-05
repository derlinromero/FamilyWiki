import { formatCompactBirthDate } from '../utils/dates';

const generationPalette = [
    {
        card: 'bg-sky-50 border-sky-300',
        header: 'bg-sky-100',
        chip: 'border-sky-200 bg-sky-50 text-sky-900',
        minimap: '#bae6fd',
    },
    {
        card: 'bg-emerald-50 border-emerald-300',
        header: 'bg-emerald-100',
        chip: 'border-emerald-200 bg-emerald-50 text-emerald-900',
        minimap: '#a7f3d0',
    },
    {
        card: 'bg-violet-50 border-violet-300',
        header: 'bg-violet-100',
        chip: 'border-violet-200 bg-violet-50 text-violet-900',
        minimap: '#ddd6fe',
    },
    {
        card: 'bg-rose-50 border-rose-300',
        header: 'bg-rose-100',
        chip: 'border-rose-200 bg-rose-50 text-rose-900',
        minimap: '#fecdd3',
    },
    {
        card: 'bg-orange-50 border-orange-300',
        header: 'bg-orange-100',
        chip: 'border-orange-200 bg-orange-50 text-orange-900',
        minimap: '#fed7aa',
    },
    {
        card: 'bg-slate-50 border-slate-300',
        header: 'bg-slate-100',
        chip: 'border-slate-200 bg-slate-50 text-slate-900',
        minimap: '#cbd5e1',
    },
    {
        card: 'bg-indigo-50 border-indigo-300',
        header: 'bg-indigo-100',
        chip: 'border-indigo-200 bg-indigo-50 text-indigo-900',
        minimap: '#c7d2fe',
    },
];

export const getGenerationStyles = (generation = 0, isFounder = false) => {
    if (isFounder || generation === 0) {
        return {
            card: 'border-amber-400 ring-2 ring-amber-300 bg-amber-50',
            header: 'bg-amber-100',
            chip: 'border-amber-200 bg-amber-50 text-amber-900',
            minimap: '#fcd34d',
        };
    }

    const paletteIndex = (Math.max(generation, 1) - 1) % generationPalette.length;
    return generationPalette[paletteIndex];
};

export const formatPersonMetadata = ({ birthDate, genderIcon }) => {
    const metadata = [];

    if (birthDate) {
        metadata.push(formatCompactBirthDate(birthDate));
    }

    if (genderIcon && genderIcon !== '?') {
        metadata.push(genderIcon);
    }

    return metadata.join(' · ');
};
