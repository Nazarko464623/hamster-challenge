// App language (SCRUM-59): Ukrainian or English.
//
// Texts are written in English right in the code and translated with t('English text').
// Ukrainian translations live in translations-uk.ts, keyed by the English text, so a
// missing translation simply shows the English original instead of breaking the screen.
//
// The chosen language is kept here so that t() works anywhere, including plain functions
// in src/lib. Screens re-render on a change through LanguageProvider (useI18n).

import { uk, type TranslationKey } from '@/lib/translations-uk';

export type { TranslationKey };
export type Language = 'uk' | 'en';

export const LANGUAGES: { id: Language; label: string; code: 'UA' | 'EN' }[] = [
  { id: 'uk', label: 'Українська', code: 'UA' },
  { id: 'en', label: 'English', code: 'EN' },
];

export const DEFAULT_LANGUAGE: Language = 'en';

let currentLanguage: Language = DEFAULT_LANGUAGE;

export function getLanguage(): Language {
  return currentLanguage;
}

/** Called by LanguageProvider only. Screens should use useI18n().setLanguage. */
export function setCurrentLanguage(language: Language) {
  currentLanguage = language;
}

export function isLanguage(value: unknown): value is Language {
  return value === 'uk' || value === 'en';
}

type TranslationParams = Record<string, string | number>;

function fillParams(text: string, params?: TranslationParams) {
  if (!params) {
    return text;
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

/**
 * Translates an English text into the current language.
 * Placeholders like {title} are filled from params: t('Join {title}', { title }).
 */
export function translateForLanguage(
  language: Language,
  key: TranslationKey,
  params?: TranslationParams
): string {
  const text = language === 'uk' ? uk[key] ?? key : key;
  return fillParams(text, params);
}

export function t(key: TranslationKey, params?: TranslationParams): string {
  return translateForLanguage(currentLanguage, key, params);
}

/** Locale for dates and numbers, e.g. "uk-UA". */
export function getLocale(language: Language = currentLanguage) {
  return language === 'uk' ? 'uk-UA' : 'en-US';
}

/** Ukrainian plural form: 1 день, 2 дні, 5 днів, 21 день, 11 днів. */
function ukPlural(count: number, one: string, few: string, many: string) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n >= 11 && n <= 14) {
    return many;
  }
  if (last === 1) {
    return one;
  }
  if (last >= 2 && last <= 4) {
    return few;
  }
  return many;
}

/** "1 day", "3 days" / "1 день", "3 дні", "7 днів". */
export function formatDays(count: number) {
  if (currentLanguage === 'uk') {
    return `${count} ${ukPlural(count, 'день', 'дні', 'днів')}`;
  }
  return `${count} ${count === 1 ? 'day' : 'days'}`;
}

/** "5 players" / "5 гравців". */
export function formatPlayers(count: number) {
  if (currentLanguage === 'uk') {
    return `${count} ${ukPlural(count, 'гравець', 'гравці', 'гравців')}`;
  }
  return `${count} ${count === 1 ? 'player' : 'players'}`;
}

/** "120 pts" / "120 балів". */
export function formatPoints(points: number) {
  const value = points.toLocaleString(getLocale());
  if (currentLanguage === 'uk') {
    return `${value} ${ukPlural(points, 'бал', 'бали', 'балів')}`;
  }
  return `${value} pts`;
}

/** Formats saved English duration values in the current language. */
export function formatBattleTime(time: string) {
  const match = /^(\d+)\s+(minutes?|hours?|days?)$/i.exec(time.trim());
  if (!match) {
    return time;
  }
  const count = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit.startsWith('minute')) {
    return formatBattleDuration(count);
  }
  if (unit.startsWith('hour')) {
    return formatBattleDuration(count * 60);
  }
  return formatDays(count);
}

export function formatBattleDuration(minutes: number) {
  if (minutes < 60) {
    return currentLanguage === 'uk' ? `${minutes} хв` : `${minutes} min`;
  }
  if (minutes <= 1440 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return currentLanguage === 'uk'
      ? `${hours} год`
      : `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  if (minutes % 1440 === 0) {
    return formatDays(minutes / 1440);
  }
  return currentLanguage === 'uk' ? `${minutes} хв` : `${minutes} min`;
}

/** Short time left: "1d 4h", "5h 11m", "12m" / "1д 4год", "5год 11хв", "12хв". */
export function formatTimeLeft(days: number, hours: number, minutes: number) {
  const [d, h, m] = currentLanguage === 'uk' ? ['д', 'год', 'хв'] : ['d', 'h', 'm'];
  if (days > 0) {
    return `${days}${d} ${hours}${h}`;
  }
  if (hours > 0) {
    return `${hours}${h} ${minutes}${m}`;
  }
  return `${minutes}${m}`;
}

const CATEGORY_KEYS: Record<string, TranslationKey> = {
  all: 'All',
  sport: 'Sport',
  sports: 'Sports',
  photo: 'Photo',
  art: 'Art',
  music: 'Music',
  gaming: 'Gaming',
  food: 'Food',
  other: 'Other',
};

/** Battle category saved in English ("Sport", "art"), shown in the current language. */
export function categoryLabel(category: string) {
  const key = CATEGORY_KEYS[category.trim().toLowerCase()];
  if (!key) {
    return category;
  }
  const label = t(key);
  // Keep the original letter case: "sport" stays lower case on the create screen.
  return category[0] === category[0]?.toLowerCase() ? label.toLowerCase() : label;
}
