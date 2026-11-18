// Small display rules with no app imports, so tests/estimates.test.mjs can run them directly.

/**
 * Estimated riding time: the straight-line distance × 1.3 (roads aren't straight) at 25 km/h, rounded up,
 * at least 1 minute; null without a distance. Always shown as an estimate.
 */
export function minutesAway(km: number | null | undefined) {
  return km == null ? null : Math.max(1, Math.ceil(((km * 1.3) / 25) * 60));
}

/** A rider shows "New" instead of stars until they have this many ratings. */
export const MIN_RATINGS = 5;

/** "4.8" once a rider has at least MIN_RATINGS ratings; null (shown as "New") before that. */
export function shownRating(rating: number | string | null | undefined, count: number | null | undefined) {
  return rating == null || (count ?? 0) < MIN_RATINGS ? null : Number(rating).toFixed(1);
}
