import { Image, type ImageStyle } from 'expo-image';
import type { StyleProp } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

// The Jareeye logo (assets/brand/jareeye-logo-original*.svg and jareeye-icon-original-*.svg, rendered and
// trimmed into assets/images/logo-jareeye-*.png). The plain files have a black "J" and lettering for light
// backgrounds; the -dark files have white ones for dark backgrounds. The orange streaks stay orange, so
// don't put the logo directly on the brand orange. Logo C (logo-c-*.png) is kept but no longer used.
const SOURCES = {
  full: { light: require('@/assets/images/logo-jareeye-full.png'), dark: require('@/assets/images/logo-jareeye-full-dark.png') },
  mark: { light: require('@/assets/images/logo-jareeye-mark.png'), dark: require('@/assets/images/logo-jareeye-mark-dark.png') },
};

/** Full logo ("J" + JAREEYE / MOTO DELIVERY) is 1200×370; the mark (the "J" alone) is 191×192. */
export const LogoRatio = { full: 1200 / 370, mark: 191 / 192 };

export function BrandLogo({
  variant,
  on,
  style,
  label,
}: {
  variant: 'full' | 'mark';
  /** The background it sits on; follows light/dark mode when left out. */
  on?: 'light' | 'dark';
  style?: StyleProp<ImageStyle>;
  /** Spoken name; the logo is hidden from screen readers when there is none. */
  label?: string;
}) {
  const scheme = useColorScheme();
  const background = on ?? (scheme === 'dark' ? 'dark' : 'light');
  return (
    <Image
      source={SOURCES[variant][background]}
      style={[{ aspectRatio: LogoRatio[variant] }, style]}
      contentFit="contain"
      accessible={!!label}
      accessibilityLabel={label}
      accessibilityIgnoresInvertColors
    />
  );
}
