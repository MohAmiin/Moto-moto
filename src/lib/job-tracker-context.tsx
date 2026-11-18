import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Vibration } from 'react-native';

import { DEFAULT_JOB_SETTINGS, JobTracker, type JobDecision, type JobSettings, type JobStep, type TrackerSnapshot } from '@/lib/job-tracker';
import { setWatchedFix } from '@/lib/location';
import { addJobPoints, dropoffOf, fetchJobSettings, reportJobDistance, reportJobStop, setRequestStatus, useMotoRequest } from '@/lib/requests';
import { useRiderRequests } from '@/lib/rider-requests-context';
import type { JobSettingsRow, MotoRequestDetail } from '@/lib/types';

// While a job is open and the app is in front, the phone reads GPS about every 5 seconds (high accuracy).
// Those readings drive the prompts and the distance on the phone. One point every 15 seconds is sent to
// the database (job_points: only the rider on the job and admins can read it; deleted after the
// retention days), for the audit letter's route. Nothing is sent outside a job.
const WATCH_MS = 5_000;
const TICK_MS = 5_000;
const SAVE_EVERY_MS = 30_000;
const POINT_EVERY_MS = 15_000;
// Points waiting to be sent (no internet) are capped; the oldest go first.
const MAX_QUEUED_POINTS = 60;
const KEY_PREFIX = 'jareeye.job.';
// If the database refuses an automatic step (e.g. the position it got is too far), wait before trying again.
const AUTO_RETRY_MS = 60_000;

type JobTrackerValue = {
  /** The current job (accepted or picked up), kept live; undefined while loading. */
  request: MotoRequestDetail | null | undefined;
  reload: () => void;
  decision: JobDecision;
  /** Distance travelled since Accept, measured on this phone. */
  distanceKm: number;
  /** GPS is being read for this job (permission given, app in front). */
  watching: boolean;
  /** What the app confirmed by itself, to tell the rider. */
  autoDone: JobStep | null;
  clearAutoDone: () => void;
  /** The rider tapped "Yes" on the prompt or the main button. */
  confirm: (step: JobStep) => Promise<void>;
  /** "Not yet". */
  dismiss: () => void;
};

const NO_DECISION: JobDecision = { prompt: null, auto: null, autoInSeconds: null, noDropoffStop: false };
const Ctx = createContext<JobTrackerValue | null>(null);

function toSettings(row: JobSettingsRow | null): JobSettings {
  if (!row) return DEFAULT_JOB_SETTINGS;
  return {
    stopRadiusM: row.stop_radius_m,
    promptSeconds: row.stop_prompt_seconds,
    autoSeconds: row.auto_confirm_seconds,
    awayM: row.away_m,
    stillSeconds: row.still_seconds,
    snoozeSeconds: row.snooze_seconds,
  };
}

async function loadSnapshot(id: string): Promise<TrackerSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + id);
    return raw ? (JSON.parse(raw) as TrackerSnapshot) : null;
  } catch {
    return null;
  }
}

function saveSnapshot(id: string, snap: TrackerSnapshot) {
  AsyncStorage.setItem(KEY_PREFIX + id, JSON.stringify(snap)).catch(() => {});
}

/**
 * Jobs that ended without the rider's tap (the customer confirmed, or the app was closed): send their
 * distance and forget them. The database ignores it for jobs that already have a measured distance.
 */
async function flushOtherJobs(activeId: string | null) {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(KEY_PREFIX) && k !== KEY_PREFIX + activeId);
    for (const key of keys) {
      const snap = await loadSnapshot(key.slice(KEY_PREFIX.length));
      try {
        if (snap && snap.km > 0) await reportJobDistance(key.slice(KEY_PREFIX.length), snap.km);
        await AsyncStorage.removeItem(key);
      } catch {
        // No internet: try again next time.
      }
    }
  } catch {
    // Storage unavailable: nothing to send.
  }
}

/**
 * Smart pickup and delivery for the rider's current job (app open only). Watches GPS, shows
 * "Picked up?" / "Delivered?" when the rules in job-tracker.ts say so, confirms by itself when they
 * allow it, asks the customer when there's no drop-off, and measures the distance.
 */
export function JobTrackerProvider({ children }: { children: ReactNode }) {
  const { jobId, reloadJob } = useRiderRequests();
  const { request, reload } = useMotoRequest(jobId ?? null);
  const [decision, setDecision] = useState<JobDecision>(NO_DECISION);
  const [distanceKm, setDistanceKm] = useState(0);
  const [watching, setWatching] = useState(false);
  const [autoDone, setAutoDone] = useState<JobStep | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const tracker = useRef<{ id: string; t: JobTracker } | null>(null);
  const settings = useRef<JobSettings>(DEFAULT_JOB_SETTINGS);
  const sending = useRef(false);
  const asked = useRef<string | null>(null);
  const lastSave = useRef(0);
  const autoBlockedUntil = useRef(0);
  const queue = useRef<{ id: string; points: { t: string; lat: number; lng: number; acc: number | null }[] }>({ id: '', points: [] });
  const lastQueuedAt = useRef(0);
  const flushing = useRef(false);

  const open = request && request.id === jobId && (request.status === 'accepted' || request.status === 'picked_up') ? request : null;
  const openId = open?.id ?? null;
  const openStatus = open?.status ?? null;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // When the job changes (or ends), send the old job's distance if nobody did, then start fresh.
  useEffect(() => {
    flushOtherJobs(jobId ?? null);
  }, [jobId]);

  // A tracker per job, starting from the saved distance (the app may have been restarted).
  useEffect(() => {
    if (!openId || !open) return;
    const info = { status: open.status as 'accepted' | 'picked_up', pickup: { lat: open.pickup_lat, lng: open.pickup_lng }, dropoff: dropoffOf(open) };
    if (tracker.current?.id === openId) {
      tracker.current.t.setJob(info);
      return;
    }
    let cancelled = false;
    Promise.all([loadSnapshot(openId), fetchJobSettings().catch(() => null)]).then(([snap, row]) => {
      if (cancelled) return;
      settings.current = toSettings(row);
      tracker.current = { id: openId, t: new JobTracker(settings.current, info, snap) };
      setDistanceKm(tracker.current.t.distanceKm);
      setDecision(NO_DECISION);
    });
    return () => {
      cancelled = true;
    };
    // `open` changes on every refresh; only the id and step matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, openStatus]);

  // Read GPS while the job is open and the app is in front.
  useEffect(() => {
    if (!openId || !active) return;
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted' || stopped) return;
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: WATCH_MS, distanceInterval: 0, mayShowUserSettingsDialog: false },
          (loc) => {
            // Fake-GPS apps can't confirm a step.
            if (loc.mocked) return;
            const tr = tracker.current;
            if (!tr || tr.id !== openId) return;
            tr.t.addFix({ lat: loc.coords.latitude, lng: loc.coords.longitude, accuracy: loc.coords.accuracy, speed: loc.coords.speed, time: loc.timestamp });
            setWatchedFix({ lat: loc.coords.latitude, lng: loc.coords.longitude });
            setDistanceKm(tr.t.distanceKm);
            if (Date.now() - lastSave.current > SAVE_EVERY_MS) {
              lastSave.current = Date.now();
              saveSnapshot(tr.id, tr.t.snapshot());
            }
          },
        );
        if (stopped) sub.remove();
        else setWatching(true);
      } catch {
        setWatching(false);
      }
    })();
    return () => {
      stopped = true;
      sub?.remove();
      setWatching(false);
      setWatchedFix(null);
      const tr = tracker.current;
      if (tr) saveSnapshot(tr.id, tr.t.snapshot());
    };
  }, [openId, active]);

  // Sends the queued points for this job; keeps them on failure for the next try.
  const flushPoints = useCallback(async () => {
    const q = queue.current;
    if (flushing.current || !q.id || q.points.length === 0) return;
    flushing.current = true;
    const batch = q.points.slice();
    try {
      await addJobPoints(q.id, batch);
      if (queue.current === q) q.points.splice(0, batch.length);
    } catch (e) {
      // A closed job never takes points again: drop them.
      if (String((e as { message?: string })?.message ?? '').includes('closed')) q.points.length = 0;
    } finally {
      flushing.current = false;
    }
  }, []);

  // Every 15 seconds during an open job: queue the newest GPS fix and send.
  useEffect(() => {
    if (!openId || !active) return;
    if (queue.current.id !== openId) queue.current = { id: openId, points: [] };
    const timer = setInterval(() => {
      const fix = tracker.current?.id === openId ? tracker.current.t.latestFix : null;
      if (fix && fix.time > lastQueuedAt.current && Date.now() - fix.time < POINT_EVERY_MS * 2) {
        lastQueuedAt.current = fix.time;
        const q = queue.current.points;
        q.push({ t: new Date(fix.time).toISOString(), lat: fix.lat, lng: fix.lng, acc: fix.accuracy != null ? Math.round(fix.accuracy) : null });
        if (q.length > MAX_QUEUED_POINTS) q.splice(0, q.length - MAX_QUEUED_POINTS);
      }
      flushPoints();
    }, POINT_EVERY_MS);
    return () => clearInterval(timer);
  }, [openId, active, flushPoints]);

  const confirm = useCallback(
    async (step: JobStep, auto = false) => {
      const tr = tracker.current;
      if (!openId || sending.current) return;
      sending.current = true;
      try {
        const fix = tr?.t.latestFix ?? null;
        await setRequestStatus(openId, step, {
          auto,
          at: fix ? { lat: fix.lat, lng: fix.lng } : null,
          distanceKm: step === 'delivered' && tr?.id === openId ? tr.t.distanceKm : null,
        });
        if (auto) setAutoDone(step);
        if (step === 'delivered') {
          // The last points go out now (the database takes them for 2 minutes after delivery).
          flushPoints();
          AsyncStorage.removeItem(KEY_PREFIX + openId).catch(() => {});
          tracker.current = null;
        }
        setDecision(NO_DECISION);
        reload();
        reloadJob();
      } finally {
        sending.current = false;
      }
    },
    [openId, reload, reloadJob, flushPoints],
  );

  // Every few seconds: should the prompt show, or the step be confirmed?
  useEffect(() => {
    if (!openId || !active) return;
    const timer = setInterval(() => {
      const tr = tracker.current;
      if (!tr || tr.id !== openId) return;
      const next = tr.t.evaluate(Date.now());
      setDecision((prev) => {
        if (next.prompt && !prev.prompt) Vibration.vibrate(400);
        return next;
      });
      if (next.noDropoffStop && asked.current !== openId) {
        asked.current = openId;
        reportJobStop(openId).catch(() => {
          asked.current = null;
        });
      }
      if (next.auto && Date.now() > autoBlockedUntil.current) {
        confirm(next.auto, true).catch(() => {
          autoBlockedUntil.current = Date.now() + AUTO_RETRY_MS;
        });
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [openId, active, confirm]);

  const dismiss = useCallback(() => {
    tracker.current?.t.dismiss(Date.now());
    setDecision(NO_DECISION);
  }, []);

  const value: JobTrackerValue = {
    request: jobId ? request : null,
    reload,
    decision: open ? decision : NO_DECISION,
    distanceKm,
    watching,
    autoDone,
    clearAutoDone: () => setAutoDone(null),
    confirm: (step) => confirm(step, false),
    dismiss,
  };
  return <Ctx value={value}>{children}</Ctx>;
}

export function useJobTracker() {
  const value = use(Ctx);
  if (!value) throw new Error('useJobTracker must be used inside JobTrackerProvider');
  return value;
}
