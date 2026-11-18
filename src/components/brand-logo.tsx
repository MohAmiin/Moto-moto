import { Image, type ImageStyle } from 'expo-image';
import type { StyleProp } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

// Logo C (assets/brand/logo-c-*.png, trimmed and resized into assets/images for the app).
// The plain files have black parts for light backgrounds; the -dark files have white parts for dark ones.
// Logo C must not sit directly on the brand orange (its orange parts disappear): put it on white or near-black.
const SOURCES = {
  full: { light: require('@/assets/images/logo-c-full.png'), dark: require('@/assets/images/logo-c-full-dark.png') },
  mark: { light: require('@/assets/images/logo-c-mark.png'), dark: require('@/assets/images/logo-c-mark-dark.png') },
};

/** Full logo (scooter + "Jareeye Moto Delivery") is 480×456; the mark (scooter only) is 240×168. */
export const LogoRatio = { full: 480 / 456, mark: 240 / 168 };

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
