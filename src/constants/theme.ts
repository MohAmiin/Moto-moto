// Jareeye design tokens (docs/DESIGN.md). The one place for colours: change them here when the logo is final.
// Brand orange #F26B1D for primary buttons, selected chips and key actions; near-black #141414 for text and
// dark buttons; warm greys for tiles and inputs on a cream page. Blue is kept only as `info` (links, notes).
// Token names are shared by every screen: `primary` is the brand orange, `ink` the near-black.
export const Colors = {
  light: {
    text: '#141414',
    textSecondary: '#6B625B',
    background: '#FBFAF8',
    backgroundElement: '#F4F1EE',
    backgroundSelected: '#FDEBDF',
    border: '#E9E4DF',
    brand: '#F26B1D',
    onBrand: '#141414',
    gold: '#F26B1D',
    onGold: '#141414',
    success: '#1F8A5B',
    successSoft: '#DFF3E8',
    warning: '#A95A12',
    warningSoft: '#FBEBD8',
    danger: '#C23B2A',
    dangerSoft: '#F9E1DD',
    info: '#2155C9',
    infoSoft: '#E6EDFB',
    // Page, cards and tiles.
    canvas: '#FBFAF8',
    surface: '#FFFFFF',
    surfaceMuted: '#F4F1EE',
    hairline: '#E9E4DF',
    // Brand orange. Text on orange is near-black (white on orange is too faint to read).
    primary: '#F26B1D',
    onPrimary: '#141414',
    primaryText: '#B4490C',
    primarySoft: '#FDEBDF',
    // Kept for older screens: the same orange family.
    accent: '#F26B1D',
    accentText: '#9A3A0A',
    accentSoft: '#FDEBDF',
    // Near-black buttons, tiles and pins.
    ink: '#141414',
    onInk: '#FFFFFF',
  },
  dark: {
    text: '#F5F2EE',
    textSecondary: '#A39A92',
    background: '#0F0E0D',
    backgroundElement: '#24211E',
    backgroundSelected: '#3A2312',
    border: '#2E2A26',
    brand: '#F26B1D',
    onBrand: '#141414',
    gold: '#F26B1D',
    onGold: '#141414',
    success: '#4CC38A',
    successSoft: '#163224',
    warning: '#E3A84A',
    warningSoft: '#3A2D16',
    danger: '#EE7A68',
    dangerSoft: '#3B201C',
    info: '#8DB1FF',
    infoSoft: '#17284D',
    canvas: '#0F0E0D',
    surface: '#1A1816',
    surfaceMuted: '#24211E',
    hairline: '#2E2A26',
    primary: '#F26B1D',
    onPrimary: '#141414',
    primaryText: '#FF9A5C',
    primarySoft: '#3A2312',
    accent: '#F26B1D',
    accentText: '#FF9A5C',
    accentSoft: '#3A2312',
    // In dark mode the "black" buttons turn near-white so they still stand out.
    ink: '#F5F2EE',
    onInk: '#141414',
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

/** Corner radii: inputs and small rows 14, buttons 16, tiles 18, cards 20, hero cards and sheets 22. */
export const Radius = {
  small: 12,
  input: 14,
  medium: 16,
  tile: 18,
  card: 20,
  large: 22,
  pill: 999,
} as const;

/** Type scale (size / line height). Headings use the medium weight; nothing heavier than bold. */
export const Type = {
  display: { fontSize: 40, lineHeight: 44 },
  title: { fontSize: 24, lineHeight: 30 },
  heading: { fontSize: 20, lineHeight: 26 },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 11, lineHeight: 15 },
} as const;

/** Soft card shadow (light mode only; dark mode uses the surface colour instead). */
export const Shadow = {
  card: { shadowColor: '#141414', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
} as const;

/** Filter chips: one compact height everywhere. */
export const ChipHeight = 36;

/** Rubik, the rounded font of the logo. Loaded in the root layout; each weight is its own font file. */
export const Fonts = {
  regular: 'Rubik_400Regular',
  medium: 'Rubik_500Medium',
  bold: 'Rubik_700Bold',
  heavy: 'Rubik_800ExtraBold',
} as const;

/** The Rubik file for a font weight; custom fonts can't be made bold with fontWeight on Android. */
export function fontFor(weight: string | number | undefined) {
  const w = Number(weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : weight);
  return w >= 800 ? Fonts.heavy : w >= 700 ? Fonts.bold : w >= 500 ? Fonts.medium : Fonts.regular;
}

/** Content never stretches across a wide screen: centred, at most this wide. */
export const MaxContentWidth = 720;
