// Pure helpers for notifications (no app imports, so tests/notifications.test.mjs can run them).

export type NotificationCategory = 'important' | 'news';
export type NotificationAudience = 'everyone' | 'riders' | 'customers' | 'online_riders' | 'riders_ending';
export type NotificationTarget = 'request' | 'membership' | 'messages';

export const AUDIENCES: NotificationAudience[] = ['everyone', 'customers', 'riders', 'online_riders', 'riders_ending'];
export const TITLE_MAX = 80;
export const BODY_MAX = 500;
/** Sends allowed in any 24 hours, across all admins (the database enforces it). */
export const DAILY_LIMIT = 3;

/** The screens a notification may open for this audience (the database checks the same rule). */
export function targetsFor(audience: NotificationAudience): NotificationTarget[] {
  if (audience === 'customers') return ['request'];
  if (audience === 'riders' || audience === 'online_riders' || audience === 'riders_ending') return ['membership', 'messages'];
  return [];
}

type Texts = { title_en: string | null; body_en: string | null; title_so: string | null; body_so: string | null };

/** The title and message in the reader's language, or the other language when only one was written. */
export function pickText(n: Texts, language: string) {
  const so = n.title_so && n.body_so ? { title: n.title_so, body: n.body_so } : null;
  const en = n.title_en && n.body_en ? { title: n.title_en, body: n.body_en } : null;
  return (language === 'so' ? (so ?? en) : (en ?? so)) ?? { title: '', body: '' };
}

/** What the admin typed is enough to send: at least one language, each with both title and message, within limits. */
export function textProblem(n: Texts): 'empty' | 'half' | 'long' | null {
  const t = (v: string | null) => (v ?? '').trim();
  const pairs = [
    [t(n.title_en), t(n.body_en)],
    [t(n.title_so), t(n.body_so)],
  ];
  if (pairs.some(([a, b]) => !!a !== !!b)) return 'half';
  if (pairs.every(([a]) => !a)) return 'empty';
  if (pairs.some(([a, b]) => a.length > TITLE_MAX || b.length > BODY_MAX)) return 'long';
  return null;
}

/**
 * The "wait a day after an update" reminder: hours left until 24 h after `updateCreatedAt`, or null when
 * the update is older (or unknown).
 */
export function hoursUntilBroadcastOk(updateCreatedAt: Date | null, now: number): number | null {
  if (!updateCreatedAt) return null;
  const left = updateCreatedAt.getTime() + 24 * 3_600_000 - now;
  return left > 0 ? Math.ceil(left / 3_600_000) : null;
}

/** Sends in the last 24 hours, and when the next one is allowed if the limit is reached. */
export function quota(sentAt: string[], now: number) {
  const recent = sentAt.map((s) => new Date(s).getTime()).filter((ms) => ms > now - 24 * 3_600_000).sort((a, b) => a - b);
  const left = Math.max(0, DAILY_LIMIT - recent.length);
  return { used: recent.length, left, nextAt: left === 0 ? new Date(recent[recent.length - DAILY_LIMIT] + 24 * 3_600_000) : null };
}
