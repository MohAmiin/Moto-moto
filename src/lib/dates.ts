// Dates with month names. Phones (and browsers) have no Somali month names, so for Somali the date is
// built here with them, e.g. "1 Janaayo 2027, 14:05"; other languages use the system's formatting.
// Pure (no app imports), so node tests can load it.

export const SO_MONTHS = [
  'Janaayo',
  'Febraayo',
  'Maarso',
  'Abriil',
  'May',
  'Juun',
  'Luuliyo',
  'Ogost',
  'Sebtembar',
  'Oktoobar',
  'Nofembar',
  'Desembar',
] as const;

type DateOptions = {
  day?: 'numeric';
  month?: 'short' | 'long';
  year?: 'numeric';
  hour?: '2-digit';
  minute?: '2-digit';
  second?: '2-digit';
};

const pad = (n: number) => String(n).padStart(2, '0');

/** A date (and time, when asked) in the app's language, in the phone's time zone. */
export function formatDate(value: string | number | Date, locale: string, options: DateOptions) {
  const d = value instanceof Date ? value : new Date(value);
  if (!locale.startsWith('so')) {
    return options.hour ? d.toLocaleString(locale, options) : d.toLocaleDateString(locale, options);
  }
  // Somali: full month names (short ones aren't widely used), 24-hour time.
  const date = [options.day ? String(d.getDate()) : null, options.month ? SO_MONTHS[d.getMonth()] : null, options.year ? String(d.getFullYear()) : null]
    .filter(Boolean)
    .join(' ');
  if (!options.hour) return date;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}${options.second ? `:${pad(d.getSeconds())}` : ''}`;
  return date ? `${date}, ${time}` : time;
}
