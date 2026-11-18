import { LTR, PDI, type TKey } from '@/lib/i18n';

// Hargeisa's eight districts (degmooyin). Customers and drivers pick one; it is stored in profiles.district.
export const AREAS = [
  'Koodbuur',
  '26 June',
  'Gacan Libaax',
  'Macalin Haaruun',
  'Ahmed Dhagax',
  'Maxamed Mooge',
  'Maxamuud Haybe',
  '31 May',
] as const;

export const DEFAULT_AREA: string = AREAS[0];

/** Choice options for area pickers. */
export const AREA_OPTIONS = AREAS.map((a) => ({ id: a as string, label: a }));

/** The saved area if it is one of the districts, otherwise the first district. */
export function toDistrict(area: string | null | undefined) {
  return area && (AREAS as readonly string[]).includes(area) ? area : DEFAULT_AREA;
}

/** "350 m away" under 1 km, otherwise "2.4 km away". */
export function distanceLabel(km: number | null, t: (key: TKey, vars?: Record<string, string | number>) => string) {
  if (km == null) return null;
  return km < 1 ? t('home.mAway', { m: Math.max(50, Math.round((km * 1000) / 50) * 50) }) : t('home.kmAway', { km: km.toFixed(1) });
}

/** Rough riding time across town at about 20 km/h, at least 1 minute; null without a distance. */
export function minutesAway(km: number | null | undefined) {
  return km == null ? null : Math.max(1, Math.round(km * 3));
}

/** Telesom's mobile prefix in Hargeisa; people often give only the 7 digits after it. */
export const DEFAULT_OPERATOR_PREFIX = '63';

/**
 * Keeps digits only, drops a leading 252, 00252 or 0, and adds 63 to a bare 7-digit number,
 * so "063 4740002", "+252 63 4740002" and "474 0002" all become "634740002".
 */
export function normalizeLocalPhone(input: string) {
  // Same rules as canonicalPhone() in pin-auth and canonical_phone() in the database.
  let digits = input.replace(/\D/g, '').replace(/^(00)?252/, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 7) digits = DEFAULT_OPERATOR_PREFIX + digits;
  return digits;
}

/**
 * Formats a local number as it's typed: "63 123 4567". Anything that isn't a plain local number (a pasted
 * +252…, 00252…, or more than 9 digits) is left as typed; normalizeLocalPhone() reads either.
 */
export function formatLocalPhoneInput(input: string) {
  const digits = input.replace(/\D/g, '');
  if (/[^\d\s]/.test(input.trim()) || digits.length > 9 || digits.startsWith('252') || digits.startsWith('0')) return input;
  return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 9)].filter(Boolean).join(' ');
}

// Signing in (and PIN resets) accept 6 to 10 digits, so accounts made before the stricter rule below
// can still sign in.
export function isValidLocalPhone(digits: string) {
  return /^\d{6,10}$/.test(digits);
}

/**
 * New accounts need a full mobile number: 9 digits after +252 (for example 63 474 0002). Nothing else
 * proves the number when signing up with a PIN, so a digit too few or too many would leave customers
 * calling the wrong person. Use after normalizeLocalPhone, which accepts +252, 0 and 7-digit forms.
 */
export function isValidNewLocalPhone(digits: string) {
  return /^[1-9]\d{8}$/.test(digits);
}

export function toE164(digits: string) {
  return `+252${digits}`;
}

export function formatPhone(phone: string | null | undefined) {
  if (!phone) return '';
  const local = normalizeLocalPhone(phone);
  return `${LTR}+252 ${local.replace(/(\d{2})(\d{3})(\d+)/, '$1 $2 $3')}${PDI}`;
}

/** "just now", "2 min ago", "3 h ago", "4 days ago"; null for no time. */
export function timeAgo(iso: string | null | undefined, t: (key: TKey, vars?: Record<string, string | number>) => string, now = Date.now()) {
  if (!iso) return null;
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return t('live.justNow');
  if (s < 3600) return t('live.minAgo', { n: Math.floor(s / 60) });
  if (s < 86_400) return t('live.hAgo', { n: Math.floor(s / 3600) });
  return t('live.dAgo', { n: Math.floor(s / 86_400) });
}
