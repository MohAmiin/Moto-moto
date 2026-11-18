// Smart pickup and delivery: watches the rider's GPS during a job and decides when to ask
// "Picked up?" / "Delivered?", when to confirm by itself, and how far the rider travelled.
//
// Plain TypeScript with no React Native imports, so the rules can be checked with scripts/test.sh.
// The rider app feeds it fixes from expo-location (see use-job-tracker.tsx).
//
// Rules (times and distances come from admin Settings, see JobSettings):
// - A fix with poor accuracy (worse than 40 m) is ignored for everything.
// - At a stop (the pickup, or a drop-off that was set): the rider must be inside `stopRadiusM` for
//   `promptSeconds`, with at least 4 good fixes and not moving fast, before "Picked up?/Delivered?" shows.
//   They count as having left only beyond stopRadiusM + 40 m, so GPS drift doesn't restart the clock.
// - Auto-confirm: after a further `autoSeconds` still inside, with at least one fix a minute meanwhile
//   and a fix from the last 30 seconds. Never from one reading. "Not yet" hides the prompt for
//   `snoozeSeconds` and turns auto-confirm off until the rider leaves the stop and comes back.
// - No drop-off: once the rider has been more than `awayM` from the pickup, "Delivered?" shows when
//   every fix for `stillSeconds` stays within 40 m. Never auto-confirmed.
// - Distance: sum of moves of at least 15 m between good fixes. A jump faster than 150 km/h counts only
//   when the next fix confirms it (a real move while the app was closed), never a one-off GPS glitch.

export type LatLng = { lat: number; lng: number };
export type Fix = LatLng & { accuracy: number | null; time: number; speed?: number | null };

export type JobSettings = {
  stopRadiusM: number;
  promptSeconds: number;
  autoSeconds: number;
  awayM: number;
  stillSeconds: number;
  snoozeSeconds: number;
};

export const DEFAULT_JOB_SETTINGS: JobSettings = {
  stopRadiusM: 60,
  promptSeconds: 60,
  autoSeconds: 300,
  awayM: 300,
  stillSeconds: 120,
  snoozeSeconds: 300,
};

export type JobStep = 'picked_up' | 'delivered';
export type JobInfo = { status: 'accepted' | 'picked_up'; pickup: LatLng; dropoff: LatLng | null };

export type JobDecision = {
  /** Show the big prompt for this step. */
  prompt: JobStep | null;
  /** Confirm this step now, without a tap. */
  auto: JobStep | null;
  /** Seconds until auto-confirm while the prompt shows (null when it won't auto-confirm). */
  autoInSeconds: number | null;
  /** The prompt is the no-drop-off "Delivered?" (the customer should be asked too). */
  noDropoffStop: boolean;
};

/** What survives an app restart: the distance so far and the last counted point. */
export type TrackerSnapshot = { km: number; last: (LatLng & { time: number }) | null };

const MAX_ACCURACY_M = 40;
const EXIT_MARGIN_M = 40;
const STILL_RADIUS_M = 40;
const MIN_FIXES = 4;
const FAST_MPS = 4; // about 14 km/h: riding past, not stopped
const FRESH_MS = 30_000;
const MIN_STEP_M = 15;
const MAX_SPEED_MPS = 42; // about 150 km/h
const JUMP_CONFIRM_M = 50;

/** Metres between two points. */
export function metres(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.sqrt(h));
}

type Visit = {
  since: number;
  fixes: number[];
  /** "Not yet" during this visit: no auto-confirm until the rider leaves. */
  dismissed: boolean;
};

export class JobTracker {
  private settings: JobSettings;
  private job: JobInfo;
  private km: number;
  private last: (LatLng & { time: number }) | null;
  private latest: Fix | null = null;
  private visit: Visit | null = null;
  private awayReached = false;
  private still: { anchor: LatLng; since: number; fixes: number } | null = null;
  private snoozedUntil = 0;
  private prevFixTime: number | null = null;
  private jump: LatLng | null = null;

  constructor(settings: JobSettings, job: JobInfo, snapshot?: TrackerSnapshot | null) {
    this.settings = settings;
    this.job = job;
    this.km = snapshot?.km ?? 0;
    this.last = snapshot?.last ?? null;
  }

  get distanceKm() {
    return this.km;
  }

  get latestFix() {
    return this.latest;
  }

  snapshot(): TrackerSnapshot {
    return { km: this.km, last: this.last };
  }

  setSettings(settings: JobSettings) {
    this.settings = settings;
  }

  /** The job moved on (picked up): the stop-watching starts again for the next stop. */
  setJob(job: JobInfo) {
    if (job.status !== this.job.status) {
      this.visit = null;
      this.still = null;
      this.awayReached = false;
      this.snoozedUntil = 0;
    }
    this.job = job;
  }

  addFix(fix: Fix) {
    if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return;
    this.latest = fix;
    this.addDistance(fix);
    this.trackVisit(fix);
    this.trackStill(fix);
  }

  /** "Not yet": hide the prompt for a while; no auto-confirm until the rider leaves this stop. */
  dismiss(now: number) {
    this.snoozedUntil = now + this.settings.snoozeSeconds * 1000;
    if (this.visit) this.visit.dismissed = true;
    // No drop-off: start the "stopped" clock again after the snooze.
    this.still = null;
  }

  evaluate(now: number): JobDecision {
    const none: JobDecision = { prompt: null, auto: null, autoInSeconds: null, noDropoffStop: false };
    if (!this.latest || now - this.latest.time > FRESH_MS) return none;
    const snoozed = now < this.snoozedUntil;
    const step: JobStep = this.job.status === 'accepted' ? 'picked_up' : 'delivered';

    // At the pickup, or at a drop-off that was set.
    if (this.target()) {
      const v = this.visit;
      if (!v) return none;
      const inside = (now - v.since) / 1000;
      if (inside < this.settings.promptSeconds || v.fixes.length < MIN_FIXES) return none;
      if (snoozed) return none;
      if (v.dismissed) return { ...none, prompt: step };
      const autoAt = this.settings.promptSeconds + this.settings.autoSeconds;
      // At least one fix a minute while waiting for auto-confirm (fixes are trimmed to the visit).
      const neededFixes = MIN_FIXES + Math.floor(this.settings.autoSeconds / 60);
      if (inside >= autoAt && v.fixes.length >= neededFixes && this.steadyFixes(v, now)) {
        return { prompt: step, auto: step, autoInSeconds: 0, noDropoffStop: false };
      }
      return { prompt: step, auto: null, autoInSeconds: Math.max(0, Math.ceil(autoAt - inside)), noDropoffStop: false };
    }

    // Picked up, no drop-off: moved away, then stopped.
    if (!this.awayReached || !this.still || snoozed) return none;
    if ((now - this.still.since) / 1000 < this.settings.stillSeconds || this.still.fixes < MIN_FIXES) return none;
    return { prompt: 'delivered', auto: null, autoInSeconds: null, noDropoffStop: true };
  }

  /** The stop being watched: the pickup, or the drop-off after pickup (null without a drop-off). */
  private target(): LatLng | null {
    return this.job.status === 'accepted' ? this.job.pickup : this.job.dropoff;
  }

  private addDistance(fix: Fix) {
    const prevTime = this.prevFixTime;
    this.prevFixTime = fix.time;
    if (!this.last) {
      this.last = { lat: fix.lat, lng: fix.lng, time: fix.time };
      return;
    }
    const d = metres(this.last, fix);
    if (d < MIN_STEP_M) {
      this.jump = null;
      return;
    }
    // Speed since the previous good fix (not since the last counted point, which may be old).
    const seconds = Math.max(1, (fix.time - (prevTime ?? this.last.time)) / 1000);
    if (d / seconds > MAX_SPEED_MPS) {
      // A jump. If the next fix agrees with it, it was a real move (e.g. the app was closed): count it then.
      if (this.jump && metres(this.jump, fix) <= JUMP_CONFIRM_M) {
        this.km += metres(this.last, this.jump) / 1000 + metres(this.jump, fix) / 1000;
        this.last = { lat: fix.lat, lng: fix.lng, time: fix.time };
        this.jump = null;
      } else {
        this.jump = { lat: fix.lat, lng: fix.lng };
      }
      return;
    }
    this.jump = null;
    this.km += d / 1000;
    this.last = { lat: fix.lat, lng: fix.lng, time: fix.time };
  }

  private trackVisit(fix: Fix) {
    const target = this.target();
    if (!target) {
      this.visit = null;
      return;
    }
    const d = metres(fix, target);
    const fast = fix.speed != null && fix.speed > FAST_MPS;
    if (this.visit) {
      if (d > this.settings.stopRadiusM + EXIT_MARGIN_M || fast) {
        this.visit = null;
      } else {
        this.visit.fixes.push(fix.time);
        return;
      }
    }
    if (d <= this.settings.stopRadiusM && !fast) this.visit = { since: fix.time, fixes: [fix.time], dismissed: false };
  }

  private trackStill(fix: Fix) {
    if (this.job.status !== 'picked_up' || this.job.dropoff) {
      this.still = null;
      return;
    }
    if (metres(fix, this.job.pickup) >= this.settings.awayM) this.awayReached = true;
    if (!this.awayReached) return;
    const fast = fix.speed != null && fix.speed > FAST_MPS;
    if (this.still && !fast && metres(fix, this.still.anchor) <= STILL_RADIUS_M) {
      this.still.fixes += 1;
    } else {
      this.still = fast ? null : { anchor: { lat: fix.lat, lng: fix.lng }, since: fix.time, fixes: 1 };
    }
  }

  /** No gap of more than 90 seconds between fixes while waiting for auto-confirm (GPS kept reporting). */
  private steadyFixes(v: Visit, now: number) {
    const from = now - this.settings.autoSeconds * 1000;
    const times = [from, ...v.fixes.filter((t) => t > from), now];
    for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > 90_000) return false;
    return true;
  }
}
