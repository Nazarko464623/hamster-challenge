import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';

import {
  DEFAULT_LANGUAGE,
  isLanguage,
  setCurrentLanguage,
  translateForLanguage,
  type TranslationKey,
  type Language,
} from '@/lib/i18n';

type LanguageContextValue = {
  /** Language the app is shown in right now. */
  language: Language;
  /** False until the player picks a language for the first time. */
  chosen: boolean;
  /** False while the saved choice is being read from the phone. */
  ready: boolean;
  setLanguage: (language: Language) => Promise<void>;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
};

const storageKey = 'hamster-battle:language:v1';
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: PropsWithChildren) {
  const [language, setLanguageState] = useState<Language>(DEFAULT_LANGUAGE);
  const [chosen, setChosen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey)
      .then((value) => {
        if (active && isLanguage(value)) {
          setCurrentLanguage(value);
          setLanguageState(value);
          setChosen(true);
        }
      })
      .catch((error: unknown) => {
        // Not fatal: the player is simply asked to pick the language again.
        console.error('Failed to load saved language:', error);
      })
      .finally(() => {
        if (active) {
          setReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const setLanguage = useCallback(async (nextLanguage: Language) => {
    // Switch at once; saving to the phone happens in the background.
    setCurrentLanguage(nextLanguage);
    setLanguageState(nextLanguage);
    setChosen(true);
    try {
      await AsyncStorage.setItem(storageKey, nextLanguage);
    } catch (error) {
      console.error('Failed to save language:', error);
      throw error;
    }
  }, []);

  const translate = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translateForLanguage(language, key, params),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ language, chosen, ready, setLanguage, t: translate }),
    [language, chosen, ready, setLanguage, translate]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** Current language and t(). A screen that calls it re-renders when the language changes. */
export function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useI18n must be used within LanguageProvider.');
  }
  return context;
}
