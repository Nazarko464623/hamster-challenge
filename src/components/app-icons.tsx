import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

export type AppSymbol = ComponentProps<typeof SymbolView>['name'];

export const APP_ICONS = {
  like: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  dislike: { ios: 'hand.thumbsdown.fill', android: 'thumb_down', web: 'thumb_down' },
  crown: { ios: 'crown.fill', android: 'workspace_premium', web: 'workspace_premium' },
  trophy: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
  camera: { ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' },
  gallery: { ios: 'photo.on.rectangle.angled', android: 'photo_library', web: 'photo_library' },
  video: { ios: 'video.fill', android: 'videocam', web: 'videocam' },
  photo: { ios: 'photo.fill', android: 'image', web: 'image' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  globe: { ios: 'globe', android: 'language', web: 'language' },
  flagCheckered: { ios: 'flag.checkered', android: 'sports_score', web: 'sports_score' },
  flag: { ios: 'flag.fill', android: 'flag', web: 'flag' },
  shield: { ios: 'shield.fill', android: 'shield', web: 'shield' },
  warning: { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' },
  ban: { ios: 'nosign', android: 'block', web: 'block' },
  bolt: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  help: { ios: 'questionmark', android: 'question_mark', web: 'question_mark' },
} as const satisfies Record<string, AppSymbol>;

const CATEGORY_SYMBOLS: Record<string, AppSymbol> = {
  sport: { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  sports: { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  photo: APP_ICONS.camera,
  art: { ios: 'paintpalette.fill', android: 'palette', web: 'palette' },
  music: { ios: 'music.note', android: 'music_note', web: 'music_note' },
  gaming: { ios: 'gamecontroller.fill', android: 'sports_esports', web: 'sports_esports' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  other: APP_ICONS.bolt,
  // Support legacy emoji icons saved in older battles without keeping literal emojis in UI.
  '\u{1F3C0}': { ios: 'basketball.fill', android: 'sports_basketball', web: 'sports_basketball' },
  '\u{1F4F7}': APP_ICONS.camera,
  '\u{1F3A8}': { ios: 'paintpalette.fill', android: 'palette', web: 'palette' },
  '\u{1F3B5}': { ios: 'music.note', android: 'music_note', web: 'music_note' },
  '\u{1F3AE}': { ios: 'gamecontroller.fill', android: 'sports_esports', web: 'sports_esports' },
  '\u{1F354}': { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  '\u2728': APP_ICONS.bolt,
  '\u26A1': APP_ICONS.bolt,
};

export function getCategorySymbol(iconOrCategory?: string): AppSymbol {
  if (!iconOrCategory) {
    return APP_ICONS.bolt;
  }
  const normalized = iconOrCategory.trim().toLowerCase();
  return CATEGORY_SYMBOLS[normalized] ?? CATEGORY_SYMBOLS[iconOrCategory.trim()] ?? APP_ICONS.bolt;
}

export function BattleCategoryIcon({
  icon,
  category,
  size = 14,
  tintColor,
}: {
  icon?: string;
  category?: string;
  size?: number;
  tintColor: string;
}) {
  const symbol = getCategorySymbol(category) !== APP_ICONS.bolt || category?.trim().toLowerCase() === 'other'
    ? getCategorySymbol(category)
    : getCategorySymbol(icon);
  return <SymbolView name={symbol} size={size} tintColor={tintColor} />;
}
