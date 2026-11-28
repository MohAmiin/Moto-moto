import { StatusBar } from 'expo-status-bar';
import { Tabs } from 'expo-router/tabs';

import { AdminIcon } from '@/components/kit';
import { RiderApplicationScreen } from '@/components/rider-application-screen';
import { IncomingRequest } from '@/components/rider/incoming-request';
import { JobPrompt } from '@/components/rider/job-prompt';
import { Fonts } from '@/constants/theme';
import { SchemeProvider } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { JobTrackerProvider } from '@/lib/job-tracker-context';
import { RiderAvailabilityProvider } from '@/lib/rider-availability-context';
import { RiderRequestsProvider } from '@/lib/rider-requests-context';

/**
 * Riders without an approved application see their application status (or the form). Approved riders
 * get Home, Map and Account, sharing one availability controller and one job tracker (GPS prompts).
 */
export default function RiderLayout() {
  const { profile, application } = useAuth();
  if (!profile) return null;
  // The application (form, pending, rejected) is light like onboarding; the rider's working screens are dark.
  if (application?.status !== 'approved')
    return (
      <SchemeProvider scheme="light">
        <RiderApplicationScreen />
      </SchemeProvider>
    );
  return (
    <SchemeProvider scheme="dark">
      <StatusBar style="light" />
      <RiderTabs riderId={profile.id} />
    </SchemeProvider>
  );
}

function RiderTabs({ riderId }: { riderId: string }) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <RiderRequestsProvider riderId={riderId}>
      <RiderAvailabilityProvider riderId={riderId}>
      <JobTrackerProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.primary,
          tabBarInactiveTintColor: theme.textSecondary,
          tabBarStyle: { backgroundColor: theme.canvas, borderTopColor: theme.hairline, borderTopWidth: 1 },
          tabBarLabelStyle: { fontSize: 11, fontFamily: Fonts.bold },
        }}>
        {/* Tab colours come from our theme (plain strings), so the casts below are safe. */}
        <Tabs.Screen
          name="index"
          options={{ title: t('tab.home'), tabBarIcon: ({ color }) => <AdminIcon name="home" size={22} color={color as string} /> }}
        />
        <Tabs.Screen
          name="history"
          options={{ title: t('rx.deliveriesTab'), tabBarIcon: ({ color }) => <AdminIcon name="history" size={22} color={color as string} /> }}
        />
        <Tabs.Screen
          name="map"
          options={{ title: t('rx.mapTab'), tabBarIcon: ({ color }) => <AdminIcon name="map" size={22} color={color as string} /> }}
        />
        <Tabs.Screen
          name="account"
          options={{ title: t('tab.account'), tabBarIcon: ({ color }) => <AdminIcon name="account" size={22} color={color as string} /> }}
        />
        {/* Opened from Home and Account, not a tab. */}
        <Tabs.Screen name="stats" options={{ href: null }} />
        <Tabs.Screen name="membership" options={{ href: null }} />
        <Tabs.Screen name="messages" options={{ href: null, tabBarStyle: { display: 'none' } }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
      </Tabs>
      {/* A request offered to this rider, and "Picked up? / Delivered?", show over any tab. */}
      <IncomingRequest />
      <JobPrompt />
      </JobTrackerProvider>
      </RiderAvailabilityProvider>
    </RiderRequestsProvider>
  );
}
