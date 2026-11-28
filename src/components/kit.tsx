import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { formatLocalPhoneInput } from '@/lib/format';

import { BrandLogo } from '@/components/brand-logo';
import { Icon, Icons } from '@/components/feed';
import { Txt, withFont } from '@/components/ui';
import { ChipHeight, MaxContentWidth, Radius, Shadow, Spacing, Type, type Palette } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';

// Building blocks for the admin screens: a compact top bar, bordered panels on a grey canvas, small
// figures, list rows, search and filter chips. Type stays light (regular and medium); colour is kept
// for status and for the things that need the admin's attention (orange).

// ---------------------------------------------------------------------------
// Icons: SF Symbols on iPhone, the app's own icons (or a plain glyph) elsewhere.
// ---------------------------------------------------------------------------

type SFSymbol = Extract<SymbolViewProps['name'], string>;

const ICONS = {
  overview: { ios: 'square.grid.2x2', png: Icons.home },
  riders: { ios: 'scooter', png: Icons.motorbike },
  customers: { ios: 'person.2', png: Icons.user },
  settings: { ios: 'gearshape', glyph: '⚙' },
  search: { ios: 'magnifyingglass', glyph: '⌕' },
  forward: { ios: 'chevron.right', glyph: '›' },
  backward: { ios: 'chevron.left', glyph: '‹' },
  key: { ios: 'key', glyph: '#' },
  attention: { ios: 'exclamationmark.circle', glyph: '!' },
  map: { ios: 'map', png: Icons.map },
  phone: { ios: 'phone', png: Icons.phone },
  person: { ios: 'person.crop.circle', png: Icons.user },
  personAdd: { ios: 'person.badge.plus', png: Icons.user },
  check: { ios: 'checkmark.circle', glyph: '✓' },
  cross: { ios: 'xmark.circle', glyph: '×' },
  clock: { ios: 'clock', png: Icons.clock },
  star: { ios: 'star', png: Icons.star },
  document: { ios: 'doc.text', glyph: '≡' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', glyph: '⎋' },
  appearance: { ios: 'circle.lefthalf.filled', glyph: '◐' },
  language: { ios: 'globe', glyph: '◎' },
  server: { ios: 'server.rack', glyph: '≡' },
  locate: { ios: 'location', png: Icons.locate },
  locationOff: { ios: 'location.slash', png: Icons.locate },
  pin: { ios: 'mappin.and.ellipse', png: Icons.mapPin },
  offline: { ios: 'wifi.exclamationmark', glyph: '!' },
  info: { ios: 'info.circle', glyph: 'i' },
  camera: { ios: 'camera', glyph: '◉' },
  power: { ios: 'power', glyph: '⏻' },
  delivery: { ios: 'shippingbox', png: Icons.route },
  home: { ios: 'house', png: Icons.home },
  account: { ios: 'person.crop.circle', png: Icons.user },
  history: { ios: 'clock.arrow.circlepath', png: Icons.history },
  stats: { ios: 'chart.bar', png: Icons.chart },
  open: { ios: 'arrow.up.right', png: Icons.open },
  slide: { ios: 'chevron.right.2', png: Icons.slide },
  plus: { ios: 'plus', png: Icons.plus },
  moped: { ios: 'scooter', png: Icons.moped },
  membership: { ios: 'person.text.rectangle', png: Icons.idBadge },
  minus: { ios: 'minus', png: Icons.minus },
  fit: { ios: 'arrow.up.left.and.arrow.down.right', png: Icons.fit },
  bell: { ios: 'bell', png: Icons.bell },
  message: { ios: 'bubble.left', png: Icons.message },
  whatsapp: { ios: 'phone.bubble', png: Icons.whatsapp },
  send: { ios: 'paperplane', png: Icons.send },
  megaphone: { ios: 'megaphone', png: Icons.megaphone },
} satisfies Record<string, { ios: SFSymbol; png?: number; glyph?: string }>;

export type AdminIconName = keyof typeof ICONS;

export function AdminIcon({ name, size = 20, color }: { name: AdminIconName; size?: number; color: string }) {
  const { isRTL } = useI18n();
  // Chevrons point the way the layout reads.
  const resolved = isRTL && name === 'forward' ? 'backward' : isRTL && name === 'backward' ? 'forward' : name;
  const icon: { ios: SFSymbol; png?: number; glyph?: string } = ICONS[resolved];
  const fallback = icon.png ? (
    <Icon source={icon.png} size={size} color={color} />
  ) : (
    <Text style={{ color, fontSize: size * 0.9, lineHeight: size, width: size, textAlign: 'center' }}>{icon.glyph}</Text>
  );
  return <SymbolView name={icon.ios} size={size} tintColor={color} weight="regular" fallback={fallback} />;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/** A screen on the grey canvas. Tab screens leave the bottom edge to the tab bar. */
export function AdminScreen({
  header,
  children,
  edges = ['top'],
  scroll = true,
  refreshControl,
  bleed = false,
}: {
  header?: ReactNode;
  children: ReactNode;
  edges?: Edge[];
  scroll?: boolean;
  /** Edge to edge: no padding or width limit (the screen lays out its own content). */
  bleed?: boolean;
  refreshControl?: React.ComponentProps<typeof ScrollView>['refreshControl'];
}) {
  const theme = useTheme();
  const body = <View style={bleed ? styles.bleed : styles.content}>{children}</View>;
  // Keyboard: the screen shrinks above it (padding, on both platforms: Android apps are edge-to-edge, so
  // the window no longer resizes by itself). It closes when the list is dragged, when something that isn't
  // a control is tapped (keyboardShouldPersistTaps="handled"), or with an input's Done key.
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: theme.canvas }}>
      {header}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={{ flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            // Phones close the keyboard when the user drags; on the web any scroll would blur the field.
            keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
            refreshControl={refreshControl}>
            {body}
          </ScrollView>
        ) : (
          body
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The logo, a title (with an optional line below), and something on the other side. */
export function TopBar({
  title,
  subtitle,
  leading,
  trailing,
  showProfile = true,
}: {
  title: string;
  subtitle?: string | null;
  /** Replaces the logo, e.g. with the rider's photo. */
  leading?: ReactNode;
  /** Replaces the admin's Settings button. */
  trailing?: ReactNode;
  showProfile?: boolean;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.bar, { borderBottomColor: theme.hairline, backgroundColor: theme.canvas }]}>
      <View style={styles.barInner}>
        {leading ?? (
          <BrandLogo variant="mark" style={styles.logo} />
        )}
        <View style={{ flex: 1 }}>
          <Txt style={styles.barTitle} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Txt>
          {subtitle ? (
            <Txt variant="muted" style={styles.barSub} numberOfLines={1}>
              {subtitle}
            </Txt>
          ) : null}
        </View>
        {trailing ??
          (showProfile ? (
            <IconButton icon="person" label={t('adm.settings')} onPress={() => router.navigate('/admin/settings')} />
          ) : null)}
      </View>
    </View>
  );
}

/** A round 38-point button with an icon, e.g. account or recenter. */
export function IconButton({
  icon,
  label,
  onPress,
  color,
  style,
}: {
  icon: AdminIconName;
  label: string;
  onPress: () => void;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.round, { backgroundColor: theme.surface, borderColor: theme.hairline, opacity: pressed ? 0.7 : 1 }, style]}>
      <AdminIcon name={icon} size={19} color={color ?? theme.textSecondary} />
    </Pressable>
  );
}

/** A tinted strip for a problem or a hint, with an optional action. */
export function Notice({
  icon,
  title,
  body,
  tone = 'warning',
  action,
}: {
  icon: AdminIconName;
  title: string;
  body?: string;
  tone?: 'warning' | 'info' | 'danger';
  action?: { label: string; onPress: () => void; busy?: boolean };
}) {
  const theme = useTheme();
  const [bg, fg] = {
    warning: [theme.warningSoft, theme.warning],
    info: [theme.infoSoft, theme.info],
    danger: [theme.dangerSoft, theme.danger],
  }[tone];
  return (
    <View accessibilityRole={tone === 'info' ? undefined : 'alert'} style={[styles.notice, { backgroundColor: bg }]}>
      <AdminIcon name={icon} size={18} color={fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={[styles.noticeTitle, { color: theme.text }]}>{title}</Txt>
        {body ? (
          <Txt variant="muted" style={styles.noticeBody}>
            {body}
          </Txt>
        ) : null}
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: action.busy, disabled: action.busy }}
          disabled={action.busy}
          onPress={action.onPress}
          hitSlop={8}
          style={({ pressed }) => [styles.noticeAction, { borderColor: fg, opacity: pressed || action.busy ? 0.6 : 1 }]}>
          {action.busy ? <ActivityIndicator size="small" color={fg} /> : <Txt style={[styles.noticeActionText, { color: fg }]}>{action.label}</Txt>}
        </Pressable>
      ) : null}
    </View>
  );
}

/** Title with a back button, for screens opened from a tab. `home`: where Back goes when there's no history (opened from a push). */
export function DetailBar({ title, home = '/admin', trailing }: { title: string; home?: string; trailing?: ReactNode }) {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.bar, { borderBottomColor: theme.hairline, backgroundColor: theme.canvas }]}>
      <View style={styles.barInner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.navigate(home as never))}
          hitSlop={6}
          style={({ pressed }) => [styles.round, { backgroundColor: theme.surface, borderColor: theme.hairline, opacity: pressed ? 0.7 : 1 }]}>
          <AdminIcon name="backward" size={18} color={theme.text} />
        </Pressable>
        <Txt style={[styles.barTitle, { flex: 1 }]} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Txt>
        {trailing}
      </View>
    </View>
  );
}

/** A white (or raised dark) surface with a hairline border. */
export function Panel({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.panel, padded && styles.panelPadded, { backgroundColor: theme.surface, borderColor: theme.hairline }, style]}>{children}</View>
  );
}

/** Small section heading with an optional action on the other side. */
export function SectionTitle({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  const theme = useTheme();
  return (
    <View style={styles.sectionTitle}>
      <Txt style={styles.sectionText} accessibilityRole="header">
        {title}
      </Txt>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={10} style={styles.sectionAction}>
          <Txt style={[styles.actionText, { color: theme.primaryText }]}>{action.label}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Figures
// ---------------------------------------------------------------------------

/** A figure that may still be loading (undefined) or have failed to load (null). Never shown as 0 then. */
export type Metric = number | string | null | undefined;

type Tone = 'primary' | 'accent' | 'success' | 'neutral';

function toneColors(theme: Palette, tone: Tone) {
  return {
    primary: { fg: theme.primaryText, bg: theme.primarySoft },
    accent: { fg: theme.accentText, bg: theme.accentSoft },
    success: { fg: theme.success, bg: theme.successSoft },
    neutral: { fg: theme.textSecondary, bg: theme.surfaceMuted },
  }[tone];
}

export function StatCard({
  icon,
  label,
  value,
  tone = 'neutral',
  onPress,
}: {
  icon: AdminIconName;
  label: string;
  value: Metric;
  tone?: Tone;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const c = toneColors(theme, tone);
  const a11yValue = value === undefined ? t('common.loading') : value === null ? t('adm.failedShort') : String(value);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${a11yValue}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.stat, { backgroundColor: theme.surface, borderColor: theme.hairline, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.statIcon, { backgroundColor: c.bg }]}>
        <AdminIcon name={icon} size={16} color={c.fg} />
      </View>
      {value === undefined ? (
        <ActivityIndicator style={styles.statSpinner} color={theme.textSecondary} />
      ) : value === null ? (
        <Txt style={[styles.statFailed, { color: theme.danger }]}>{t('adm.failedShort')}</Txt>
      ) : (
        <Txt style={styles.statValue}>{value}</Txt>
      )}
      <Txt variant="muted" style={styles.statLabel} numberOfLines={2}>
        {label}
      </Txt>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  last = false,
  accessibilityLabel,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string | null;
  trailing?: ReactNode;
  onPress?: () => void;
  last?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline },
        pressed && { backgroundColor: theme.surfaceMuted },
      ]}>
      {leading}
      <View style={styles.rowText}>
        <Txt style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="muted" style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
      {onPress ? <AdminIcon name="forward" size={14} color={theme.textSecondary} /> : null}
    </Pressable>
  );
}

export function SearchField({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
      <AdminIcon name="search" size={16} color={theme.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        // The list filters as you type, so Search just closes the keyboard.
        submitBehavior="blurAndSubmit"
        accessibilityLabel={placeholder}
        style={[withFont({ fontWeight: '400' }), styles.searchInput, { color: theme.text }]}
      />
    </View>
  );
}

/** Compact, scrollable filter chips with optional counts. */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const theme = useTheme();
  return (
    // flexGrow 0: on web a horizontal ScrollView otherwise grows into spare height and the chips stretch with it.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipBar} contentContainerStyle={styles.chips} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.id)}
            style={[
              styles.chip,
              selected
                ? { backgroundColor: theme.ink, borderColor: theme.ink }
                : { backgroundColor: theme.surface, borderColor: theme.hairline },
            ]}>
            <Txt style={[styles.chipText, { color: selected ? theme.onInk : theme.text }, selected && { fontWeight: '700' }]} numberOfLines={1}>
              {o.label}
              {o.count != null ? <Txt style={[styles.chipText, { color: selected ? theme.onInk : theme.textSecondary, opacity: selected ? 0.7 : 1 }]}>{`  ${o.count}`}</Txt> : null}
            </Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Tabs like Today / 7 days or the language: a sand track, the selected one a white pill. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return (
    <View accessibilityRole="tablist" style={[styles.segTrack, { backgroundColor: theme.sand }, style]}>
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.id)}
            style={[styles.seg, selected && [{ backgroundColor: dark ? theme.border : theme.surface }, Shadow.segment]]}>
            <Txt
              numberOfLines={1}
              style={[styles.segText, { color: selected ? theme.text : theme.textSecondary }, selected && { fontWeight: '700' }]}>
              {o.label}
              {o.count != null ? <Txt style={[styles.segText, { color: theme.textSecondary }]}>{` ${o.count}`}</Txt> : null}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small uppercase label above a value: "PICKUP", "DROP-OFF · OPTIONAL". */
export function FieldLabel({ text, color }: { text: string; color?: string }) {
  const theme = useTheme();
  return <Txt style={[styles.upper, { color: color ?? theme.textSecondary }]}>{text}</Txt>;
}

export type BadgeTone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const theme = useTheme();
  const [bg, fg] = {
    neutral: [theme.surfaceMuted, theme.textSecondary],
    primary: [theme.primarySoft, theme.primaryText],
    accent: [theme.accentSoft, theme.accentText],
    success: [theme.successSoft, theme.success],
    warning: [theme.warningSoft, theme.warning],
    danger: [theme.dangerSoft, theme.danger],
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={withFont([styles.badgeText, { color: fg }])} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A short, calm empty state inside a panel. */
export function EmptyNote({ icon, title, body }: { icon: AdminIconName; title: string; body?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <AdminIcon name={icon} size={22} color={theme.textSecondary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={styles.emptyTitle}>{title}</Txt>
        {body ? (
          <Txt variant="muted" style={styles.emptyBody}>
            {body}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** A labelled text input in the kit's style. */
export function TextField({
  label,
  help,
  error,
  style,
  ...input
}: React.ComponentProps<typeof TextInput> & { label: string; help?: string; error?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel text={label} />
      <TextInput
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        // A "Done" key that closes the keyboard (notes too: they're short, so Enter doesn't add lines).
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        {...input}
        style={[
          withFont({ fontWeight: '400' }),
          styles.field,
          { color: theme.text, backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.border },
          input.multiline && { minHeight: 84, textAlignVertical: 'top' },
          style,
        ]}
      />
      {error ? (
        <Txt color="danger" style={styles.fieldHelp}>
          {error}
        </Txt>
      ) : help ? (
        <Txt variant="muted" style={styles.fieldHelp}>
          {help}
        </Txt>
      ) : null}
    </View>
  );
}

/** One white card of fields separated by thin dividers (forms). */
export function FieldGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.hairline }, style]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 && { borderTopWidth: 1, borderTopColor: theme.hairline }}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** A field inside a FieldGroup: small uppercase label above a borderless value. */
export function GroupInput({ label, style, ...input }: React.ComponentProps<typeof TextInput> & { label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.groupItem}>
      <FieldLabel text={label} />
      <TextInput
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        {...input}
        style={[withFont({ fontWeight: '600' }), styles.groupInput, { color: theme.text }, style]}
      />
    </View>
  );
}

/** Any content under a small label inside a FieldGroup (chips, pickers). */
export function GroupItem({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <View style={styles.groupItem}>
      {label ? <FieldLabel text={label} /> : null}
      {children}
    </View>
  );
}

/** A +252 phone number field in the kit's style. Numbers always read left to right. */
export function PhoneTextField({
  label,
  value,
  onChangeText,
  help,
  error,
  inputRef,
  onSubmitEditing,
  onFilled,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  help?: string;
  error?: string;
  inputRef?: Ref<TextInput>;
  /** The keyboard's "Next" key; without it the key is "Done". */
  onSubmitEditing?: () => void;
  /** Called once the 9 digits of a number are typed, e.g. to move on to the PIN. */
  onFilled?: () => void;
}) {
  const theme = useTheme();
  function change(v: string) {
    const formatted = formatLocalPhoneInput(v);
    const digits = formatted.replace(/\D/g, '');
    onChangeText(formatted);
    if (onFilled && digits.length === 9 && value.replace(/\D/g, '').length === 8) onFilled();
  }
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel text={label} />
      <View style={[styles.phoneRow, ltr, { backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.border }]}>
        <Txt style={[styles.phonePrefix, { borderColor: theme.border }]}>+252</Txt>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={change}
          keyboardType="number-pad"
          returnKeyType={onSubmitEditing ? 'next' : 'done'}
          submitBehavior={onSubmitEditing ? 'submit' : 'blurAndSubmit'}
          onSubmitEditing={onSubmitEditing}
          autoComplete="tel"
          textContentType="telephoneNumber"
          placeholder="63 123 4567"
          placeholderTextColor={theme.textSecondary}
          maxLength={16}
          accessibilityLabel={label}
          style={[withFont({ fontWeight: '400' }), styles.phoneInput, { color: theme.text }]}
        />
      </View>
      {error ? (
        <Txt color="danger" style={styles.fieldHelp} accessibilityRole="alert">
          {error}
        </Txt>
      ) : help ? (
        <Txt variant="muted" style={styles.fieldHelp} accessibilityLiveRegion="polite">
          {help}
        </Txt>
      ) : null}
    </View>
  );
}


/** A labelled value on a detail screen. */
export function InfoLine({ label, value, last = false }: { label: string; value: string | null | undefined; last?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.info, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
      <FieldLabel text={label} />
      <Txt style={styles.infoValue}>{value || '—'}</Txt>
    </View>
  );
}

/** A full-width button: orange for the one main action, ink, outlined (secondary), or quiet red. */
export function AdminButton({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}: {
  title: string;
  onPress: () => void;
  /** primary: brand orange (main actions). dark: near-black (Call, secondary actions). accent: same as primary. */
  kind?: 'primary' | 'accent' | 'dark' | 'outline' | 'danger';
  icon?: AdminIconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  // On dark screens the secondary buttons are see-through with a thin border.
  const flat = useColorScheme() === 'dark' ? 'transparent' : theme.surface;
  const p = {
    primary: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary },
    accent: { bg: theme.primary, fg: theme.onPrimary, border: theme.primary },
    dark: { bg: theme.ink, fg: theme.onInk, border: theme.ink },
    outline: { bg: flat, fg: theme.text, border: theme.border },
    danger: { bg: flat, fg: theme.danger, border: theme.border },
  }[kind];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: p.bg, borderColor: p.border, opacity: inactive ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <>
          {icon ? <AdminIcon name={icon} size={17} color={p.fg} /> : null}
          <Text style={withFont([styles.buttonText, { color: p.fg }])}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

// Phone numbers read left to right in every language (native only; web ignores `direction`).
const ltr = Platform.OS === 'web' ? {} : ({ direction: 'ltr' } as const);

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  bleed: { flexGrow: 1 },
  bar: { borderBottomWidth: StyleSheet.hairlineWidth },
  barInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 52,
  },
  logo: { height: 30 },
  barTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  barSub: { fontSize: 13, lineHeight: 17 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, borderRadius: Radius.input, paddingHorizontal: Spacing.three - 2, paddingVertical: Spacing.two + 2 },
  noticeTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  noticeBody: { fontSize: 13, lineHeight: 18 },
  noticeAction: { minHeight: 36, minWidth: 44, paddingHorizontal: Spacing.three - 2, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  noticeActionText: { fontSize: 13, fontWeight: '700' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  panel: { borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden' },
  panelPadded: { padding: Spacing.three, gap: Spacing.two },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, marginBottom: -Spacing.one },
  sectionText: { fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.2 },
  sectionAction: { minHeight: 44, justifyContent: 'center' },
  actionText: { fontSize: 14, fontWeight: '700' },
  stat: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 104,
    borderRadius: Radius.tile,
    borderWidth: 1,
    padding: Spacing.three - 2,
    gap: Spacing.one + 2,
  },
  statIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  statFailed: { fontSize: 14, lineHeight: 34, fontWeight: '600' },
  statSpinner: { alignSelf: 'flex-start', height: 32 },
  statLabel: { fontSize: 13, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, minHeight: 60, paddingVertical: Spacing.two + 2, paddingHorizontal: Spacing.three },
  rowText: { flex: 1, gap: 1 },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  rowSub: { fontSize: 13, lineHeight: 18 },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.input, paddingHorizontal: Spacing.three - 4, minHeight: 48 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: Spacing.two },
  chipBar: { flexGrow: 0, flexShrink: 0 },
  // alignItems center + fixed height: chips are never stretched; end padding so the last one isn't clipped.
  chips: { gap: Spacing.two, paddingVertical: 2, paddingRight: Spacing.three, alignItems: 'center' },
  chip: { height: ChipHeight, borderRadius: Radius.pill, borderWidth: 1, paddingHorizontal: 16, justifyContent: 'center', alignSelf: 'center' },
  chipText: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
  segTrack: { flexDirection: 'row', borderRadius: Radius.pill, padding: 4, gap: 4 },
  seg: { flex: 1, minHeight: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.two },
  segText: { fontSize: 14, lineHeight: 18, fontWeight: '500' },
  upper: { ...Type.label },
  group: { borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden' },
  groupItem: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.three - 4, gap: 4, minHeight: 64, justifyContent: 'center' },
  groupInput: { fontSize: 16, paddingVertical: 4, minHeight: 32 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start', maxWidth: 160 },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  empty: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingVertical: Spacing.two },
  emptyTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  emptyBody: { fontSize: 13, lineHeight: 18 },
  info: { paddingVertical: Spacing.two + 2, gap: 2 },
  field: { borderWidth: 1, borderRadius: Radius.input, minHeight: 52, paddingHorizontal: Spacing.three - 4, paddingVertical: Spacing.two + 2, fontSize: 15 },
  fieldHelp: { fontSize: 12, lineHeight: 16 },
  phoneRow: { flexDirection: 'row', borderWidth: 1, borderRadius: Radius.input, overflow: 'hidden', minHeight: 52 },
  phonePrefix: { paddingHorizontal: Spacing.three - 4, alignSelf: 'center', fontSize: 15, fontWeight: '600', borderRightWidth: 1, writingDirection: 'ltr' },
  phoneInput: { flex: 1, paddingHorizontal: Spacing.three - 4, fontSize: 15, fontVariant: ['tabular-nums'], textAlign: 'left', writingDirection: 'ltr' },
  infoValue: { fontSize: 15, lineHeight: 21 },
  button: { minHeight: 56, borderRadius: Radius.medium, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
