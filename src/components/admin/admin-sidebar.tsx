import type { BottomTabBarProps } from 'expo-router/tabs';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { AdminIcon, type AdminIconName } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { fetchApplications, fetchPinResets } from '@/lib/admin';
import { useI18n, type TKey } from '@/lib/i18n';

const INK = Colors.dark;
/** How often the badge counts refresh. */
const REFRESH_MS = 60_000;

type Item = { key: string; icon: AdminIconName; label: TKey; tab?: string; go?: () => void; count?: number };

/**
 * The admin navigation on a wide screen (web, 1000+ wide): an ink sidebar with the logo, the tabs, and
 * shortcuts to applications (with the waiting count) and PIN resets.
 */
export function AdminSidebar({ state, navigation }: BottomTabBarProps) {
  const { t } = useI18n();
  const [counts, setCounts] = useState<{ apps?: number; pins?: number }>({});
  useEffect(() => {
    let active = true;
    const load = () =>
      Promise.allSettled([fetchApplications(), fetchPinResets()]).then(([a, p]) => {
        if (!active) return;
        setCounts({
          apps: a.status === 'fulfilled' ? a.value.filter((x) => x.status === 'pending').length : undefined,
          pins: p.status === 'fulfilled' ? p.value.length : undefined,
        });
      });
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const current = state.routes[state.index]?.name;
  const items: Item[] = [
    { key: 'index', icon: 'overview', label: 'adm.overview', tab: 'index' },
    { key: 'live', icon: 'locate', label: 'live.title', tab: 'live' },
    { key: 'riders', icon: 'riders', label: 'adm.riders', tab: 'riders' },
    {
      key: 'apps',
      icon: 'document',
      label: 'adm.segApps',
      count: counts.apps,
      go: () => router.navigate({ pathname: '/admin/riders', params: { filter: 'pending' } }),
    },
    { key: 'pins', icon: 'key', label: 'adm.pinResets', count: counts.pins, go: () => router.push('/admin/resets') },
    { key: 'customers', icon: 'customers', label: 'adm.customers', tab: 'customers' },
    { key: 'settings', icon: 'settings', label: 'adm.settings', tab: 'settings' },
  ];

  return (
    <SafeAreaView edges={['top', 'bottom', 'left']} style={[styles.bar, { backgroundColor: INK.canvas }]}>
      <View style={styles.logoRow}>
        <BrandLogo variant="full" on="dark" style={styles.logo} label="Jareeye Moto Delivery" />
        <View style={[styles.pill, { borderColor: INK.border }]}>
          <Txt style={[styles.pillText, { color: INK.text }]}>{t('adm.adminPill')}</Txt>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        {items.map((it) => {
          const active = it.tab != null && it.tab === current;
          const onPress = it.go ?? (() => navigation.navigate(it.tab!));
          return (
            <Pressable
              key={it.key}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              onPress={onPress}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.item,
                (active || hovered) && { backgroundColor: INK.surface },
                pressed && { opacity: 0.8 },
              ]}>
              <AdminIcon name={it.icon} size={19} color={active ? INK.primary : INK.textSecondary} />
              <Txt style={[styles.itemText, { color: active ? INK.text : INK.textSecondary }, active && { fontWeight: '700' }]} numberOfLines={1}>
                {t(it.label)}
              </Txt>
              {it.count ? (
                <View style={[styles.badge, { backgroundColor: INK.primary }]}>
                  <Txt style={[styles.badgeText, { color: INK.onPrimary }]}>{it.count}</Txt>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { width: 248, paddingHorizontal: Spacing.three, paddingVertical: Spacing.four - 4, gap: Spacing.four },
  logoRow: { gap: Spacing.three - 4, alignItems: 'flex-start', paddingHorizontal: Spacing.two },
  logo: { height: 38 },
  pill: { borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 11, lineHeight: 15, fontWeight: '700', letterSpacing: 0.5 },
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, minHeight: 44, paddingHorizontal: Spacing.three - 4, borderRadius: 12 },
  itemText: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '500' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
});
