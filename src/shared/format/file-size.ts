/** Each unit and from how many bytes it shows: decimal, as file managers show them. */
const UNITS = [
    ['terabyte', 1e12],
    ['gigabyte', 1e9],
    ['megabyte', 1e6],
    ['kilobyte', 1e3],
] as const;

/** A size as people read it: bytes, kB, MB, GB or TB (decimal, as file managers show them). */
export function fileSize(bytes: number, locale: string): string {
    const [unit, scale] = UNITS.find(([, from]) => bytes >= from) ?? ['byte', 1];
    return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit,
        unitDisplay: 'short',
        maximumFractionDigits: unit === 'byte' ? 0 : 1,
    }).format(bytes / scale);
}
