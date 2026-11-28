import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * A circular progress ring without SVG: two half-discs, each clipped to one half and rotated.
 * `progress` 0–1 fills clockwise from the top.
 */
export function ProgressRing({
  size,
  stroke,
  progress,
  color,
  track,
  children,
}: {
  size: number;
  stroke: number;
  progress: number;
  color: string;
  track: string;
  children?: ReactNode;
}) {
  const deg = Math.max(0, Math.min(1, progress)) * 360;
  // A circle with its top and right borders coloured is a 180° arc; rotated by (deg - 135) it covers
  // [deg - 180, deg]. Each half shows the part of that arc on its side.
  const arc = (rotation: number, offset: number) => (
    <View
      style={{
        position: 'absolute',
        left: offset,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: stroke,
        borderColor: 'transparent',
        borderTopColor: color,
        borderRightColor: color,
        transform: [{ rotate: `${rotation}deg` }],
      }}
    />
  );
  return (
    <View style={{ width: size, height: size, direction: 'ltr' }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: stroke, borderColor: track }]} />
      {deg > 0 ? (
        <View style={{ position: 'absolute', left: size / 2, width: size / 2, height: size, overflow: 'hidden' }}>
          {arc(Math.min(deg, 180) - 135, -size / 2)}
        </View>
      ) : null}
      {deg > 180 ? (
        <View style={{ position: 'absolute', left: 0, width: size / 2, height: size, overflow: 'hidden' }}>{arc(deg - 135, 0)}</View>
      ) : null}
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>{children}</View>
    </View>
  );
}
