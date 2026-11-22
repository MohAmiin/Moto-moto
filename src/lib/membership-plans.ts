// Pure helpers for membership plans and the free period date (no app imports, so node tests can load them).
// Re-exported from lib/membership.ts.
import type { Language, Translate } from './i18n';

/** A plan's name in the app's language (Somali, else English). */
export function planName(p: { name_en?: string | null; name_so?: string | null; plan_name_en?: string | null; plan_name_so?: string | null }, language: Language) {
  const en = p.name_en ?? p.plan_name_en ?? null;
  const so = p.name_so ?? p.plan_name_so ?? null;
  return (language === 'so' ? so : en) ?? en ?? so ?? null;
}

/** "1 day", "7 days", "6 hours". */
export function planLength(hours: number, t: Translate) {
  if (hours % 24 !== 0) return t('mem.lenHours', { n: hours });
  const days = hours / 24;
  return days === 1 ? t('mem.lenDay') : t('mem.lenDays', { n: days });
}

// Hargeisa is UTC+3 all year (no daylight saving). The free period ends at the end of the chosen day there.
const EAT_MS = 3 * 3_600_000;

/** "2027-01-15" (typed by an admin) → the end of that day in Hargeisa, as an ISO time; null if not a date. */
export function endOfDayEat(text: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d, 23, 59, 59);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return new Date(utc - EAT_MS).toISOString();
}

/** An ISO time → its day in Hargeisa, "2027-01-15". */
export function dayEat(iso: string | null | undefined) {
  return iso ? new Date(new Date(iso).getTime() + EAT_MS).toISOString().slice(0, 10) : '';
}
