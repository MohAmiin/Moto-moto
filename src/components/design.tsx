// Redesign building blocks (docs/designs/jareeye-redesign-mockups.html): the orange hero card, the
// request tracker, square tiles, small figures and the rider row with a black Call button.
// Colours come from the theme tokens; the hero is brand orange in both light and dark mode.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, PanResponder, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AdminIcon, type AdminIconName } from '@/components/kit';
import { RiderAvatar } from '@/components/rider-avatar';
import { Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const ORANGE = Colors.light.primary;
/** Room for the slide knob on the left of the label. */
const KNOB_SPACE = 56;
const INK = Colors.light.ink;
/** Secondary text and the not-yet parts of the tracker on orange. */
const ON_ORANGE_SOFT = '#4A2008';
const ON_ORANGE_FAINT = '#7A3410';

/** Text colours inside a hero card: dark on orange, light on near-black. */
type HeroTone = 'orange' | 'ink';
const HeroToneContext = createContext<HeroTone>('orange');
const HERO_TEXT = {
  orange: { title: INK, body: '#3A1A06', soft: ON_ORANGE_SOFT },
  ink: { title: '#FFFFFF', body: '#E9E4DF', soft: '#C9C2BB' },
};

/**
 * The card at the top of a screen: brand orange, or near-black (`tone="ink"`, e.g. a rider who is
 * offline). The same in light and dark mode. Tappable when `onPress` is given.
 */
export function HeroCard({
  children,
  onPress,
  label,
  style,
  tone = 'orange',
}: {
  children: ReactNode;
  onPress?: () => void;
  /** Spoken description when the whole card is a button. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  tone?: HeroTone;
}) {
  const body = (
    <HeroToneContext.Provider value={tone}>
      <View style={[styles.hero, tone === 'ink' && { backgroundColor: INK, borderWidth: 1, borderColor: '#2A2724' }, style]}>{children}</View>
    </HeroToneContext.Provider>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [pressed && { opacity: 0.9 }]}>
      {body}
    </Pressable>
  );
}

/** Small line on the hero, e.g. "Your moto · On the way", with an optional icon on the other side. */
export function HeroKicker({ text, icon, dot, onPress, label }: { text: string; icon?: AdminIconName; dot?: string; onPress?: () => void; label?: string }) {
  const c = HERO_TEXT[useContext(HeroToneContext)];
  const Wrap = onPress ? Pressable : View;
  return (
    <Wrap
      {...(onPress ? { onPress, accessibilityRole: 'button' as const, accessibilityLabel: label ?? text, hitSlop: 8 } : {})}
      style={[styles.kicker, onPress && { minHeight: 32 }]}>
      {dot ? <View style={[styles.kickerDot, { backgroundColor: dot }]} /> : null}
      <Txt style={[styles.kickerText, { color: c.soft }]} numberOfLines={1}>
        {text}
      </Txt>
      {icon ? <AdminIcon name={icon} size={16} color={c.soft} /> : null}
    </Wrap>
  );
}

export function HeroTitle({ children }: { children: ReactNode }) {
  const c = HERO_TEXT[useContext(HeroToneContext)];
  return (
    <Txt style={[styles.heroTitle, { color: c.title }]} accessibilityRole="header">
      {children}
    </Txt>
  );
}

export function HeroBody({ children }: { children: ReactNode }) {
  const c = HERO_TEXT[useContext(HeroToneContext)];
  return <Txt style={[styles.heroBody, { color: c.body }]}>{children}</Txt>;
}

/** A big number with a label below, for figures on a hero card. */
export function HeroFigure({ value, label }: { value: string; label: string }) {
  const c = HERO_TEXT[useContext(HeroToneContext)];
  return (
    <View style={{ flex: 1, gap: 1 }} accessible accessibilityLabel={`${label}: ${value}`}>
      <Txt style={[styles.heroFigure, { color: c.title }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt style={[styles.heroFigureLabel, { color: c.soft }]} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

/**
 * A hero button. On orange: near-black (`ghost`: outlined). On near-black: orange (`ghost`: outlined white).
 * Shows a spinner while `loading`.
 */
export function InkButton({
  title,
  icon,
  onPress,
  style,
  ghost = false,
  loading = false,
  disabled = false,
}: {
  title: string;
  icon?: AdminIconName;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  ghost?: boolean;
  loading?: boolean;
  disabled?: boolean;
}) {
  const tone = useContext(HeroToneContext);
  const bg = ghost ? 'transparent' : tone === 'ink' ? ORANGE : INK;
  const fg = ghost ? (tone === 'ink' ? '#FFFFFF' : INK) : tone === 'ink' ? INK : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.inkButton,
        { backgroundColor: bg },
        ghost && { borderWidth: 1.5, borderColor: fg },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.85 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon ? <AdminIcon name={icon} size={18} color={ghost ? fg : tone === 'ink' ? INK : ORANGE} /> : null}
      <Txt style={[styles.inkButtonText, { color: fg }]}>{title}</Txt>
    </Pressable>
  );
}

/**
 * Sent → Accepted → Picked up → Delivered. `current` is the step in progress (0–3); steps before it are
 * done. With `done` every step is ticked.
 */
export function Tracker({ steps, current, done = false }: { steps: string[]; current: number; done?: boolean }) {
  const label = steps.map((s, i) => `${s}${done || i < current ? ' ✓' : i === current ? ' …' : ''}`).join(', ');
  return (
    <View accessible accessibilityLabel={label}>
      <View style={styles.trackRow}>
        {steps.map((_, i) => {
          const isDone = done || i < current;
          const isNow = !done && i === current;
          return (
            <View key={i} style={i === steps.length - 1 ? styles.trackLast : styles.trackCell}>
              <View style={[styles.dot, isDone ? styles.dotDone : isNow ? styles.dotNow : styles.dotLater]}>
                {isDone ? <AdminIcon name="check" size={13} color={ORANGE} /> : isNow ? <AdminIcon name="moped" size={13} color={INK} /> : null}
              </View>
              {i < steps.length - 1 ? (
                <View style={styles.dots}>
                  {Array.from({ length: 5 }, (_, k) => (
                    <View key={k} style={[styles.tiny, { backgroundColor: isDone ? INK : ON_ORANGE_FAINT }]} />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      <View style={styles.trackLabels}>
        {steps.map((s, i) => (
          <Txt key={i} style={[styles.trackLabel, i === 0 ? { textAlign: 'left' } : i === steps.length - 1 ? { textAlign: 'right' } : null]} numberOfLines={1}>
            {s}
          </Txt>
        ))}
      </View>
    </View>
  );
}

/** A square shortcut: icon above a short label. `dark` is the near-black main tile. */
export function Tile({ icon, label, onPress, dark = false }: { icon: AdminIconName; label: string; onPress: () => void; dark?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: dark ? theme.ink : theme.surfaceMuted }, pressed && { opacity: 0.8 }]}>
      <AdminIcon name={icon} size={24} color={dark ? theme.primary : theme.text} />
      <Txt style={[styles.tileText, { color: dark ? theme.onInk : theme.text }]} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** A small figure with a line below, e.g. "4 online / within 2 km". */
export function MiniStat({ value, label }: { value: string; label: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.mini, { backgroundColor: theme.surfaceMuted }]} accessible accessibilityLabel={`${value}, ${label}`}>
      <Txt style={styles.miniValue} numberOfLines={1}>
        {value}
      </Txt>
      <Txt variant="muted" style={styles.miniLabel} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

/** Rider photo, name, a detail line and a black Call button. `selected` outlines the row in orange. */
export function RiderCallRow({
  name,
  photoPath,
  detail,
  callText,
  callLabel,
  onCall,
  onPress,
  selected = false,
  onOrange = false,
}: {
  name: string;
  photoPath: string | null;
  detail: string;
  /** Visible button text, e.g. "Call". */
  callText: string;
  /** Spoken, e.g. "Call Hassan". */
  callLabel: string;
  /** Left out when the rider's number isn't shown. */
  onCall?: () => void;
  onPress?: () => void;
  selected?: boolean;
  /** On the orange hero: a white row. */
  onOrange?: boolean;
}) {
  const theme = useTheme();
  const main = (
    <>
      <RiderAvatar name={name} photoPath={photoPath} size={40} round />
      <View style={{ flex: 1, gap: 1 }}>
        <Txt style={[styles.rowName, onOrange && { color: INK }]} numberOfLines={1}>
          {name}
        </Txt>
        <Txt style={[styles.rowDetail, { color: onOrange ? Colors.light.textSecondary : theme.textSecondary }]} numberOfLines={1}>
          {detail}
        </Txt>
      </View>
    </>
  );
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: onOrange ? '#FFFFFF' : theme.surface, borderColor: selected ? theme.primary : onOrange ? '#FFFFFF' : theme.hairline },
      ]}>
      {onPress ? (
        <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]}>
          {main}
        </Pressable>
      ) : (
        <View style={styles.rowMain}>{main}</View>
      )}
      {onCall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={callLabel}
          onPress={onCall}
          hitSlop={6}
          // Near-black on light cards and on the orange hero; light on dark cards (dark mode).
          style={({ pressed }) => [styles.call, { backgroundColor: onOrange ? INK : theme.ink }, pressed && { opacity: 0.85 }]}>
          <AdminIcon name="phone" size={15} color={onOrange ? '#FFFFFF' : theme.onInk} />
          <Txt style={[styles.callText, { color: onOrange ? '#FFFFFF' : theme.onInk }]}>{callText}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: ORANGE, borderRadius: Radius.large, padding: Spacing.three, gap: Spacing.two },
  kicker: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  kickerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  kickerDot: { width: 10, height: 10, borderRadius: 5 },
  heroFigure: { fontSize: 24, lineHeight: 30, fontWeight: '500', fontVariant: ['tabular-nums'] },
  heroFigureLabel: { fontSize: 12, lineHeight: 16 },
  heroTitle: { fontSize: 24, lineHeight: 30, fontWeight: '500' },
  heroBody: { fontSize: 15, lineHeight: 21 },
  inkButton: {
    borderRadius: Radius.medium,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    marginTop: Spacing.one,
  },
  inkButtonText: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  trackRow: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.one },
  trackCell: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  trackLast: { flexGrow: 0, flexShrink: 0 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: INK },
  dotNow: { backgroundColor: '#FFFFFF' },
  dotLater: { borderWidth: 2, borderColor: ON_ORANGE_FAINT },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingHorizontal: 2 },
  tiny: { width: 3, height: 3, borderRadius: 1.5 },
  trackLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  trackLabel: { flex: 1, fontSize: 11, lineHeight: 15, color: ON_ORANGE_SOFT, textAlign: 'center' },
  tile: { flex: 1, borderRadius: Radius.tile, paddingVertical: Spacing.three, paddingHorizontal: Spacing.two, alignItems: 'center', gap: 6, minHeight: 84, justifyContent: 'center' },
  tileText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  mini: { flex: 1, borderRadius: Radius.input, padding: Spacing.two + 4, gap: 1 },
  miniValue: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  miniLabel: { fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.input, borderWidth: 1, paddingEnd: Spacing.two + 2 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, paddingVertical: Spacing.two + 2, paddingStart: Spacing.two + 2, minHeight: 60 },
  rowName: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  rowDetail: { fontSize: 12, lineHeight: 17 },
  call: { borderRadius: Radius.small, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 40 },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.medium, borderWidth: 1, paddingEnd: Spacing.three },
  cardMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, padding: Spacing.three - 4, minHeight: 76 },
  cardRating: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  onlineDot: { position: 'absolute', right: 0, bottom: 1, width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  softCall: { borderRadius: Radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 42 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: Radius.pill, paddingHorizontal: 12, minHeight: 32 },
  pillDot: { width: 9, height: 9, borderRadius: 4.5 },
  pillText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  menu: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingHorizontal: Spacing.three, minHeight: 60 },
  menuText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  menuValue: { fontSize: 14, lineHeight: 19, maxWidth: 160 },
  badge: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  // Outlined so the near-black track still shows on the dark-mode background.
  slide: { backgroundColor: INK, borderRadius: Radius.large, minHeight: 64, justifyContent: 'center', padding: 6, borderWidth: 1, borderColor: '#3A3530' },
  slideText: { color: '#FFFFFF', fontSize: 15, lineHeight: 20, fontWeight: '500', textAlign: 'center', paddingLeft: KNOB_SPACE },
  knob: { position: 'absolute', left: 6, top: 6, bottom: 6, width: 52, borderRadius: Radius.medium, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  callText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});

/**
 * A nearby rider (concept layout): photo with a green online dot, name and number, rating with its
 * count (or "New"), time and distance, and Call. Call is the secondary action: soft orange, so the
 * screen's orange "Request a moto" stays the main button.
 */
export function RiderCard({
  name,
  photoPath,
  code,
  rating,
  meta,
  callText,
  callLabel,
  onCall,
  onPress,
  selected = false,
}: {
  name: string;
  photoPath: string | null;
  /** "JRY-003". */
  code: string | null;
  /** "★ 4.9 (128)" or "New". */
  rating: string;
  /** "~2 min away · 0.6 km". */
  meta: string | null;
  callText: string;
  callLabel: string;
  onCall?: () => void;
  onPress?: () => void;
  selected?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: selected ? theme.primary : theme.hairline }]}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.cardMain, pressed && { opacity: 0.7 }]}>
        <View>
          <RiderAvatar name={name} photoPath={photoPath} size={52} round />
          <View style={[styles.onlineDot, { backgroundColor: theme.success, borderColor: theme.surface }]} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.rowName} numberOfLines={1}>
            {name}
          </Txt>
          <Txt style={[styles.cardRating, { color: theme.primaryText }]} numberOfLines={1}>
            {rating}
          </Txt>
          {meta || code ? (
            <Txt style={[styles.rowDetail, { color: theme.textSecondary }]} numberOfLines={1}>
              {[code, meta].filter(Boolean).join(' · ')}
            </Txt>
          ) : null}
        </View>
      </Pressable>
      {onCall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={callLabel}
          onPress={onCall}
          hitSlop={6}
          style={({ pressed }) => [styles.softCall, { backgroundColor: theme.primarySoft }, pressed && { opacity: 0.8 }]}>
          <AdminIcon name="phone" size={16} color={theme.primaryText} />
          <Txt style={[styles.callText, { color: theme.primaryText }]}>{callText}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export type Presence = 'online' | 'offline' | 'busy' | 'job';

/** "● Online" etc. Green is used only for online. */
export function StatusPill({ presence, label }: { presence: Presence; label: string }) {
  const theme = useTheme();
  const color = presence === 'online' ? theme.success : presence === 'offline' ? theme.textSecondary : theme.primaryText;
  return (
    <View style={[styles.pill, { borderColor: color }]} accessible accessibilityLabel={label}>
      <View style={[styles.pillDot, { backgroundColor: color }]} />
      <Txt style={[styles.pillText, { color }]} numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** A row in a menu list: icon, title, optional badge, chevron. */
export function MenuRow({
  icon,
  title,
  badge,
  value,
  onPress,
  last = false,
}: {
  icon: AdminIconName;
  title: string;
  badge?: { label: string; tone: 'success' | 'warning' | 'muted' } | null;
  /** Shown before the chevron, e.g. the district. */
  value?: string | null;
  onPress: () => void;
  last?: boolean;
}) {
  const theme = useTheme();
  const tone = badge
    ? { success: [theme.successSoft, theme.success], warning: [theme.primarySoft, theme.primaryText], muted: [theme.surfaceMuted, theme.textSecondary] }[badge.tone]
    : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.menu,
        !last && { borderBottomWidth: 1, borderBottomColor: theme.hairline },
        pressed && { backgroundColor: theme.canvas },
      ]}>
      <AdminIcon name={icon} size={20} color={theme.text} />
      <Txt style={styles.menuText} numberOfLines={1}>
        {title}
      </Txt>
      {badge && tone ? (
        <View style={[styles.badge, { backgroundColor: tone[0] }]}>
          <Txt style={[styles.badgeText, { color: tone[1] }]}>{badge.label}</Txt>
        </View>
      ) : null}
      {value ? (
        <Txt variant="muted" style={styles.menuValue} numberOfLines={1}>
          {value}
        </Txt>
      ) : null}
      <AdminIcon name="forward" size={16} color={theme.textSecondary} />
    </Pressable>
  );
}


/**
 * Slide to confirm: drag the orange knob to the end to confirm (so a pocket tap can't do it). Screen
 * readers get a single "activate" action instead of the drag; a plain tap on the knob shows a hint.
 */
export function SlideToConfirm({ label, onConfirm, busy = false, disabled = false }: { label: string; onConfirm: () => void; busy?: boolean; disabled?: boolean }) {
  const [width, setWidth] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const max = Math.max(0, width - KNOB - 12);
  // The drag handlers read the latest values from this object (updated after each render).
  // The drag handlers read the latest values from the controller (updated after each render).
  const [slide] = useState(() => slideController(x));
  useEffect(() => {
    slide.update({ max, off: disabled || busy, confirm: onConfirm });
  });

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate' && !disabled && !busy) onConfirm();
      }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.slide, (disabled || busy) && { opacity: 0.6 }]}>
      <Txt style={styles.slideText} numberOfLines={1}>
        {label}
      </Txt>
      <Animated.View {...slide.pan.panHandlers} style={[styles.knob, { transform: [{ translateX: x }] }]}>
        {busy ? <ActivityIndicator color={INK} /> : <AdminIcon name="slide" size={22} color={INK} />}
      </Animated.View>
    </View>
  );
}

const KNOB = 52;

type SlideLive = { max: number; off: boolean; confirm: () => void };

/** The knob's drag: follows the finger; past 85% it confirms, otherwise it springs back. */
function slideController(x: Animated.Value) {
  let live: SlideLive = { max: 0, off: false, confirm: () => {} };
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => !live.off,
    onMoveShouldSetPanResponder: (_, g) => !live.off && Math.abs(g.dx) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => x.setValue(Math.min(Math.max(0, g.dx), live.max)),
    onPanResponderRelease: (_, g) => {
      const { max, confirm } = live;
      if (max > 0 && g.dx >= max * 0.85) {
        Animated.timing(x, { toValue: max, duration: 80, useNativeDriver: false }).start(() => {
          confirm();
          Animated.timing(x, { toValue: 0, duration: 250, delay: 400, useNativeDriver: false }).start();
        });
      } else {
        Animated.spring(x, { toValue: 0, useNativeDriver: false }).start();
      }
    },
  });
  return {
    pan,
    update(next: SlideLive) {
      live = next;
    },
  };
}
