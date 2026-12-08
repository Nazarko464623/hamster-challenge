import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type AppSymbol = ComponentProps<typeof SymbolView>['name'];

export const APP_ICONS = {
  like: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  dislike: { ios: 'hand.thumbsdown.fill', android: 'thumb_down', web: 'thumb_down' },
  crown: { ios: 'crown.fill', android: 'crown', web: 'crown' },
  trophy: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
  camera: { ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' },
  gallery: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
  video: { ios: 'video.fill', android: 'videocam', web: 'videocam' },
  photo: { ios: 'photo.fill', android: 'photo', web: 'photo' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  globe: { ios: 'globe', android: 'language', web: 'language' },
} as const satisfies Record<string, AppSymbol>;

const CATEGORY_SYMBOLS: Record<string, AppSymbol> = {
  sport: { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  sports: { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  '🏀': { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  photo: APP_ICONS.camera,
  '📷': APP_ICONS.camera,
  art: { ios: 'paintpalette.fill', android: 'palette', web: 'palette' },
  '🎨': { ios: 'paintpalette.fill', android: 'palette', web: 'palette' },
  music: { ios: 'music.note', android: 'music_note', web: 'music_note' },
  '🎵': { ios: 'music.note', android: 'music_note', web: 'music_note' },
  gaming: { ios: 'gamecontroller.fill', android: 'sports_esports', web: 'sports_esports' },
  '🎮': { ios: 'gamecontroller.fill', android: 'sports_esports', web: 'sports_esports' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  '🍔': { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  other: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  '✨': { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  '⚡': { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
};

export function resolveBattleCategorySymbol(category?: string, icon?: string): AppSymbol {
  const normalizedCategory = category?.trim().toLowerCase() ?? '';
  const normalizedIcon = icon?.trim().toLowerCase() ?? '';
  return (
    CATEGORY_SYMBOLS[normalizedCategory] ??
    CATEGORY_SYMBOLS[normalizedIcon] ??
    CATEGORY_SYMBOLS.other
  );
}

export function BattleCategoryIcon({
  category,
  icon,
  size = 14,
  color,
  style,
}: {
  category?: string;
  icon?: string;
  size?: number;
  color: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SymbolView
      name={resolveBattleCategorySymbol(category, icon)}
      size={size}
      tintColor={color}
      style={style}
    />
  );
}
