import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { unregisterPush } from '@/lib/push';
import { withTimeout } from '@/lib/rider-availability';
import { markStartup } from '@/lib/startup-timing';
import { onAccountDisabled, supabase, supabaseStorageKey } from '@/lib/supabase';
import type { Profile, RiderApplication } from '@/lib/types';

type AuthState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  application: RiderApplication | null;
  /**
   * The account couldn't be loaded (no internet or a slow server) and nothing is saved on this phone.
   * The app shows a "can't connect" screen with Try again, never the create-profile screen.
   */
  accountError: boolean;
  /** Re-reads the profile and rider application, e.g. after onboarding. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

// The account (profile + rider application) saved on this phone, so the app opens at once next time
// and refreshes it in the background.
const ACCOUNT_KEY = 'jareeye.account';
type SavedAccount = { userId: string; profile: Profile | null; application: RiderApplication | null };
// Startup calls give up after this long; the app then uses what is saved, or offers Try again.
const STARTUP_TIMEOUT_MS = 8_000;
const TIMED_OUT = Symbol('timed out');

async function readSaved(): Promise<{ session: Session | null; account: SavedAccount | null }> {
  try {
    const [rawSession, rawAccount] = await Promise.all([AsyncStorage.getItem(supabaseStorageKey), AsyncStorage.getItem(ACCOUNT_KEY)]);
    const session = rawSession ? (JSON.parse(rawSession) as Session) : null;
    const account = rawAccount ? (JSON.parse(rawAccount) as SavedAccount) : null;
    return { session: session?.user?.id ? session : null, account };
  } catch {
    return { session: null, account: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [application, setApplication] = useState<RiderApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [accountError, setAccountError] = useState(false);
  // Whether a profile is showing (saved or loaded): a failed refresh then keeps it instead of erroring.
  const haveAccount = useRef(false);

  const loadAccount = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      haveAccount.current = false;
      setProfile(null);
      setApplication(null);
      setAccountError(false);
      AsyncStorage.removeItem(ACCOUNT_KEY).catch(() => {});
      return;
    }
    const result = await withTimeout<
      | [{ data: Profile | null; error: unknown }, { data: RiderApplication | null; error: unknown }]
      | typeof TIMED_OUT
    >(
      Promise.all([
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle<Profile>(),
        supabase.from('rider_applications').select('*').eq('user_id', userId).maybeSingle<RiderApplication>(),
      ]),
      STARTUP_TIMEOUT_MS,
      TIMED_OUT,
    );
    if (result === TIMED_OUT || result[0].error || result[1].error) {
      // Keep what is showing; with nothing saved, offer Try again (never the create-profile screen).
      if (!haveAccount.current) setAccountError(true);
      return;
    }
    const [{ data: p }, { data: a }] = result;
    haveAccount.current = true;
    setProfile(p ?? null);
    setApplication(a ?? null);
    setAccountError(false);
    markStartup('account');
    AsyncStorage.setItem(ACCOUNT_KEY, JSON.stringify({ userId, profile: p ?? null, application: a ?? null } satisfies SavedAccount)).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    // 1. What is saved on this phone: open the right screen at once.
    readSaved().then(({ session: saved, account }) => {
      if (!active || !saved || !account || account.userId !== saved.user.id) return;
      setSession((current) => current ?? saved);
      haveAccount.current = true;
      setProfile(account.profile);
      setApplication(account.application);
      setLoading(false);
      markStartup('cached');
    });
    // 2. The real sign-in (refreshed if it expired), then the account, in the background.
    withTimeout<Awaited<ReturnType<typeof supabase.auth.getSession>> | typeof TIMED_OUT>(supabase.auth.getSession(), STARTUP_TIMEOUT_MS, TIMED_OUT).then(async (result) => {
      if (!active) return;
      markStartup('session');
      if (result === TIMED_OUT) {
        // No answer in time: with a saved account the app is already open; otherwise use the saved
        // sign-in (if any) and try the account once, which shows Try again if it fails too.
        const { session: saved } = await readSaved();
        if (!active) return;
        if (!haveAccount.current) {
          setSession(saved);
          await loadAccount(saved?.user.id);
        }
        setLoading(false);
        return;
      }
      setSession(result.data.session);
      await loadAccount(result.data.session?.user.id);
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      // Avoid awaiting Supabase calls inside the callback; defer the profile load.
      setTimeout(() => loadAccount(next?.user.id), 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadAccount]);

  // Riders waiting for approval see the decision as soon as an admin makes it.
  const userId = session?.user.id;
  const isRider = profile?.role === 'rider';
  useEffect(() => {
    if (!userId || !isRider) return;
    const channel = supabase
      .channel(`application-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rider_applications', filter: `user_id=eq.${userId}` },
        (payload) => setApplication((payload.new as RiderApplication) ?? null),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, isRider]);

  const refresh = useCallback(() => loadAccount(session?.user.id), [loadAccount, session?.user.id]);

  // The database said "account disabled": reload the account so the disabled screen shows at once.
  useEffect(() => onAccountDisabled(() => void refresh()), [refresh]);
  const signOut = useCallback(async () => {
    // While still signed in: this phone stops getting this person's notifications.
    await unregisterPush();
    await supabase.auth.signOut();
    haveAccount.current = false;
    AsyncStorage.removeItem(ACCOUNT_KEY).catch(() => {});
  }, []);

  return (
    <AuthContext value={{ loading, session, profile, application, accountError, refresh, signOut }}>{children}</AuthContext>
  );
}

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
