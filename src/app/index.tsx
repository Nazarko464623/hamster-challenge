import { BlurTargetView } from 'expo-blur';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { welcomeBlurTarget } from '@/components/auth-blur-target';
import { APP_ICONS } from '@/components/app-icons';
import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { LanguagePicker } from '@/components/language-picker';
import { useI18n } from '@/components/language-provider';
import { LANGUAGES } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export default function WelcomeScreen() {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t, language, chosen, ready, setLanguage } = useI18n();
  const otherLanguage = LANGUAGES.find((item) => item.id !== language) ?? LANGUAGES[0];
  const chooseLanguage = (nextLanguage: typeof language) => {
    setLanguage(nextLanguage).catch(() => {
      // The language is already switched; it just was not saved for the next launch.
    });
  };

  useEffect(() => {
    // On the very first launch the player picks a language before anything else.
    if (!chosen) {
      return;
    }
    let isMounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!isMounted) {
        return;
      }

      if (error) {
        console.error('Failed to restore Supabase session:', error);
        return;
      }

      if (data.session) {
        const metadataNickname = data.session.user.user_metadata.nickname;
        const nickname =
          typeof metadataNickname === 'string' && metadataNickname.trim()
            ? metadataNickname.trim()
            : data.session.user.email?.split('@')[0] ?? 'Player';

        router.replace({ pathname: '/feed', params: { nickname } });
      }
    }).catch((error: unknown) => {
      if (isMounted) {
        console.error('Failed to restore Supabase session:', error);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [chosen]);

  return (
    <BlurTargetView ref={welcomeBlurTarget} style={styles.container}>
      <StatusBar hidden />

      <Image
        accessibilityLabel="HamstBattle hamster logo"
        contentFit="contain"
        source={require('@/assets/icons/homyak.svg')}
        style={styles.hamsterLogo}
      />

      {ready && !chosen ? (
        <View style={styles.actions}>
          <Text accessibilityRole="header" style={styles.languageTitle}>
            Оберіть мову{'\n'}Choose your language
          </Text>
          <LanguagePicker large value={null} onChange={chooseLanguage} />
        </View>
      ) : null}

      {ready && chosen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Change language to {language}', { language: otherLanguage.label })}
            hitSlop={8}
            onPress={() => chooseLanguage(otherLanguage.id)}
            style={({ pressed }) => [styles.languageSwitch, pressed && styles.languageSwitchPressed]}>
            <View style={styles.languageSwitchContent}>
              <SymbolView
                name={APP_ICONS.globe}
                size={15}
                tintColor={themeColor('#F3F0EB', mode, 'tintColor')}
              />
              <Text style={styles.languageSwitchText}>{otherLanguage.code}</Text>
            </View>
          </Pressable>
      ) : null}

      {ready && chosen ? (
        <>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Sign up')}
              onPress={() => router.push('/signup')}
              style={({ pressed }) => [
                styles.button,
                styles.signUpButton,
                pressed && styles.pressedSignUpButton,
              ]}>
              {({ pressed }) => (
                <Text style={[styles.signUpText, pressed && styles.pressedSignUpText]}>
                  {t('Sign up')}
                </Text>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Log in')}
              onPress={() => router.push('/login')}
              style={({ pressed }) => [
                styles.button,
                styles.logInButton,
                pressed && styles.pressedLogInButton,
              ]}>
              {({ pressed }) => (
                <Text style={[styles.logInText, pressed && styles.pressedLogInText]}>
                  {t('Log in')}
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={styles.legalText}>
            {t('By continuing, you agree to the')}{' '}
            <Text
              accessibilityRole="link"
              onPress={() => router.push('/terms')}
              suppressHighlighting
              style={styles.legalLink}>
              {t('Terms of Use')}
            </Text>
            {'\n'}{t('and')}{' '}
            <Text
              accessibilityRole="link"
              onPress={() => router.push('/privacy')}
              suppressHighlighting
              style={styles.legalLink}>
              {t('Privacy Policy')}
            </Text>
          </Text>
        </>
      ) : null}

      <Image
        accessibilityLabel="JoPa production"
        contentFit="contain"
        source={
          mode === 'dark'
            ? require('@/assets/icons/JoPa production.svg')
            : require('@/assets/icons/JoPa production-light.svg')
        }
        style={styles.productionLogo}
      />
    </BlurTargetView>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 402 : undefined,
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#171717',
  },
  hamsterLogo: {
    position: 'absolute',
    top: '26%',
    width: 266,
    height: 193,
  },
  actions: {
    position: 'absolute',
    top: '59.8%',
    width: '64%',
    gap: 18,
  },
  button: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#F28C28',
    shadowColor: '#4A4A4A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 3,
  },
  signUpButton: {
    backgroundColor: '#F28C28',
    borderColor: '#F28C28',
  },
  logInButton: {
    backgroundColor: '#171717',
    borderColor: '#F28C28',
  },
  signUpText: {
    color: '#5D2707',
    fontSize: 20,
    fontWeight: '600',
  },
  logInText: {
    color: '#F28C28',
    fontSize: 20,
    fontWeight: '600',
  },
  pressedSignUpButton: {
    backgroundColor: '#D96B0B',
    borderColor: '#D96B0B',
  },
  pressedSignUpText: {
    color: '#3B1804',
  },
  pressedLogInButton: {
    backgroundColor: 'rgba(242, 140, 40, 0.15)',
  },
  pressedLogInText: {
    color: '#FFAA45',
  },
  languageTitle: {
    marginBottom: 6,
    color: '#F3F0EB',
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 24,
    textAlign: 'center',
  },
  languageSwitch: {
    position: 'absolute',
    top: 48,
    right: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 16,
    backgroundColor: '#202020',
  },
  languageSwitchPressed: {
    opacity: 0.7,
  },
  languageSwitchContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  languageSwitchText: {
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
  },
  legalText: {
    position: 'absolute',
    bottom: '7.7%',
    width: '100%',
    color: '#8D8D8D',
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  legalLink: {
    color: '#F28C28',
    textDecorationLine: 'underline',
  },
  productionLogo: {
    position: 'absolute',
    bottom: '1%',
    width: 140,
    height: 51,
  },
});
