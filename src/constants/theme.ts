// Jareeye design tokens: "ink & orange". The one place for colours.
// ink #121110 for text, dark surfaces and dark buttons; orange #F2661C for the ONE main action on a screen
// (text on orange is always ink, never white); warm paper and sand for light pages. No blue anywhere.
// Light or dark follows the user's choice in Account (lib/appearance.ts; default: the phone's setting).
// Token names are shared by every screen: `primary` is the orange, `ink` the near-black.
export const Ink = '#121110';
export const Orange = '#F2661C';

export const Colors = {
  light: {
    text: '#121110',
    textSecondary: '#6B655D',
    background: '#F7F5F1',
    backgroundElement: '#ECE7DF',
    backgroundSelected: '#FDE8DB',
    border: '#E3DDD3',
    brand: '#121110',
    onBrand: '#FFFFFF',
    gold: '#F2661C',
    onGold: '#121110',
    success: '#1E7A45',
    successDot: '#2E9E5B',
    successSoft: '#E1F1E7',
    warning: '#A84A12',
    warningSoft: '#FDE8DB',
    danger: '#B3261E',
    dangerSoft: '#F8E1DE',
    info: '#121110',
    infoSoft: '#ECE7DF',
    // Page, cards and tiles.
    canvas: '#F7F5F1',
    surface: '#FFFFFF',
    surfaceMuted: '#ECE7DF',
    hairline: '#ECE7DF',
    sand: '#ECE7DF',
    sand2: '#E3DDD3',
    starEmpty: '#CFC7BB',
    // Orange. Text on orange is ink (white on orange is too faint to read).
    primary: '#F2661C',
    onPrimary: '#121110',
    primaryText: '#A84A12',
    primarySoft: '#FDE8DB',
    accent: '#F2661C',
    accentText: '#8A3A0E',
    accentSoft: '#FDE8DB',
    // Near-black buttons, tiles and pins.
    ink: '#121110',
    onInk: '#FFFFFF',
  },
  dark: {
    text: '#F4F1EC',
    textSecondary: '#A39C92',
    background: '#121110',
    backgroundElement: '#2A2724',
    backgroundSelected: '#3A2312',
    border: '#34302C',
    brand: '#F4F1EC',
    onBrand: '#121110',
    gold: '#F2661C',
    onGold: '#121110',
    success: '#4CC38A',
    successDot: '#2E9E5B',
    successSoft: '#163224',
    warning: '#F2A36B',
    warningSoft: '#3A2312',
    danger: '#EE7A68',
    dangerSoft: '#3B201C',
    info: '#F4F1EC',
    infoSoft: '#2A2724',
    canvas: '#121110',
    surface: '#1C1A18',
    surfaceMuted: '#2A2724',
    hairline: '#2A2724',
    sand: '#2A2724',
    sand2: '#34302C',
    starEmpty: '#4A453F',
    primary: '#F2661C',
    onPrimary: '#121110',
    primaryText: '#FF9A5C',
    primarySoft: '#3A2312',
    accent: '#F2661C',
    accentText: '#FF9A5C',
    accentSoft: '#3A2312',
    // On dark the "black" buttons turn off-white so they still stand out.
    ink: '#F4F1EC',
    onInk: '#121110',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Palette = { [K in ThemeColor]: string };

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corner radii: inputs 16, buttons 16, tiles 20, cards 22, hero cards 26, bottom sheets 28 (top corners). */
export const Radius = {
  small: 12,
  input: 16,
  medium: 16,
  tile: 20,
  card: 22,
  large: 26,
  sheet: 28,
  pill: 999,
} as const;

/** Type scale (size / line height). Headings use the medium weight; nothing heavier than bold. */
export const Type = {
  display: { fontSize: 40, lineHeight: 44, letterSpacing: -0.8 },
  title: { fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  heading: { fontSize: 18, lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 11, lineHeight: 15 },
  /** Small uppercase labels: "PICKUP", "DROP-OFF · OPTIONAL". */
  label: { fontSize: 11, lineHeight: 15, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '600' },
} as const;

/** Shadows only for things floating over the map (top pills, bottom sheet) and selected segments. */
export const Shadow = {
  card: { shadowColor: '#121110', shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  float: { shadowColor: '#121110', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  segment: { shadowColor: '#121110', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
} as const;

/** Filter chips: one compact height everywhere. */
export const ChipHeight = 40;

/** Plus Jakarta Sans. Loaded in the root layout; each weight is its own font file (400/500/600/700). */
export const Fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  bold: 'PlusJakartaSans_600SemiBold',
  heavy: 'PlusJakartaSans_700Bold',
} as const;

/** The font file for a font weight; custom fonts can't be made bold with fontWeight on Android. */
export function fontFor(weight: string | number | undefined) {
  const w = Number(weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : weight);
  return w >= 700 ? Fonts.heavy : w >= 600 ? Fonts.bold : w >= 500 ? Fonts.medium : Fonts.regular;
}

/** Content never stretches across a wide screen: centred, at most this wide. */
export const MaxContentWidth = 720;
