const MONTHS_ES = [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
];

export function getTodayIsoDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function isFutureIsoDate(value) {
    return Boolean(value) && value > getTodayIsoDate();
}

export function formatCompactBirthDate(value) {
    if (!value) return '';
    const [year, month, day] = value.split('-');
    if (!year || !month || !day) return value;
    return `Nac. ${day}/${month}/${year}`;
}

export function formatLongBirthDate(value) {
    if (!value) return '';
    const [year, month, day] = value.split('-');
    const monthIndex = Number(month) - 1;
    if (!year || !day || monthIndex < 0 || monthIndex >= MONTHS_ES.length) return value;
    return `${Number(day)} de ${MONTHS_ES[monthIndex]} de ${year}`;
}
