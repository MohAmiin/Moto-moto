import { Image } from 'expo-image';

import { Monogram } from '@/components/ui';
import { riderPhotoUrl } from '@/lib/rider';

/** The driver's face photo, or their initials until they add one. Always a circle; `highlight` = suggested rider. */
export function RiderAvatar({
  name,
  photoPath,
  size = 52,
  highlight = false,
}: {
  name: string;
  photoPath: string | null | undefined;
  size?: number;
  /** Kept for older call sites; avatars are always round now. */
  round?: boolean;
  highlight?: boolean;
}) {
  const url = riderPhotoUrl(photoPath);
  const radius = size / 2;
  if (!url) return <Monogram name={name} size={size} radius={radius} highlight={highlight} />;
  return (
    <Image
      source={{ uri: url }}
      style={{ width: size, height: size, borderRadius: radius }}
      contentFit="cover"
      accessibilityLabel={name}
      transition={150}
    />
  );
}
