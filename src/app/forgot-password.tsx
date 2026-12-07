import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { useI18n } from '@/components/language-provider';
import { hasInvalidEmailChars, isValidEmail } from '@/lib/email-domains';
import { supabase } from '@/lib/supabase';

// SCRUM-63: password reset.
// 1. The player enters the email; Supabase sends a letter with a 6-digit code and a link.
// 2. The player types the code here (works everywhere, also in Expo Go) or taps the link,
//    which opens this screen again with a recovery session in the URL.
// 3. The player sets a new password and goes straight to the feed.

type Step = 'email' | 'code' | 'password' | 'done';

function readRecoveryTokens(url: string | null) {
  if (!url || !url.includes('#')) {
    return null;
  }
  const params = new URLSearchParams(url.slice(url.indexOf('#') + 1));
  const error = params.get('error_description');
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (error) {
    return { error: error.replace(/\+/g, ' ') };
  }
  if (accessToken && refreshToken && params.get('type') === 'recovery') {
    return { accessToken, refreshToken };
  }
  return null;
}

export default function ForgotPasswordScreen() {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { email: initialEmail } = useLocalSearchParams<{ email?: string }>();
  const linkingUrl = Linking.useLinkingURL();
  const handledUrl = useRef<string | null>(null);

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(typeof initialEmail === 'string' ? initialEmail : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeatedPassword, setRepeatedPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);

  // The link from the letter opens this screen with the recovery session after "#".
  useEffect(() => {
    const url =
      Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : linkingUrl;
    if (!url || handledUrl.current === url) {
      return;
    }
    handledUrl.current = url;
    const tokens = readRecoveryTokens(url);
    if (!tokens) {
      return;
    }
    if ('error' in tokens) {
      setMessage({ text: t('This link has expired. Ask for a new code.'), tone: 'error' });
      return;
    }
    supabase.auth
      .setSession({ access_token: tokens.accessToken, refresh_token: tokens.refreshToken })
      .then(({ error }) => {
        if (error) {
          setMessage({ text: t('This link has expired. Ask for a new code.'), tone: 'error' });
          return;
        }
        setMessage(null);
        setStep('password');
      });
  }, [linkingUrl, t]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const sendCode = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setMessage({ text: t('email is required.'), tone: 'error' });
      return;
    }
    if (hasInvalidEmailChars(trimmed)) {
      setMessage({ text: t('use latin letters only (a-z), switch your keyboard to english.'), tone: 'error' });
      return;
    }
    if (!isValidEmail(trimmed)) {
      setMessage({ text: t('enter a valid email address.'), tone: 'error' });
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo:
          Platform.OS === 'web' && typeof window !== 'undefined'
            ? `${window.location.origin}/forgot-password`
            : Linking.createURL('/forgot-password'),
      });
      if (error) {
        const details = `${error.code ?? ''} ${error.message}`.toLowerCase();
        setMessage({
          text:
            details.includes('rate limit') || details.includes('over_email_send_rate_limit')
              ? t('too many attempts. wait a little and try again.')
              : t('Could not send the letter. Please try again.'),
          tone: 'error',
        });
        return;
      }
      // Supabase answers the same for unknown emails, so nobody can find out who is registered.
      setStep('code');
      setMessage({
        text: t('If this email has an account, we sent a letter with a code to it.'),
        tone: 'info',
      });
    } catch {
      setMessage({ text: t('could not connect. check your internet and try again.'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async () => {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setMessage({ text: t('Enter the code from the letter.'), tone: 'error' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token,
        type: 'recovery',
      });
      if (error) {
        setMessage({ text: t('The code is wrong or has expired.'), tone: 'error' });
        return;
      }
      setStep('password');
    } catch {
      setMessage({ text: t('could not connect. check your internet and try again.'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async () => {
    if (password.length < 8 || !/\d/.test(password)) {
      setMessage({ text: t('use at least 8 characters and 1 number.'), tone: 'error' });
      return;
    }
    if (password !== repeatedPassword) {
      setMessage({ text: t('passwords do not match.'), tone: 'error' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error) {
        const details = `${error.code ?? ''} ${error.message}`.toLowerCase();
        setMessage({
          text: details.includes('same_password')
            ? t('The new password must be different from the old one.')
            : details.includes('weak_password')
              ? t('choose a stronger password and try again.')
              : t('Could not save the new password. Ask for a new code and try again.'),
          tone: 'error',
        });
        return;
      }
      setStep('done');
      const savedNickname = data.user?.user_metadata?.nickname;
      const nickname =
        typeof savedNickname === 'string' && savedNickname.trim()
          ? savedNickname.trim()
          : data.user?.email?.split('@')[0] ?? 'Player';
      router.replace({ pathname: '/feed', params: { nickname } });
    } catch {
      setMessage({ text: t('could not connect. check your internet and try again.'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const placeholderColor = themeColor('#999999', mode);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}>
      <StatusBar hidden />
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Go back')}
          hitSlop={8}
          onPress={goBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {step === 'password' || step === 'done' ? t('New password') : t('Reset password')}
        </Text>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}>
        {step === 'email' ? (
          <>
            <Text style={styles.intro}>
              {t('Enter the email of your account. We will send a code to reset the password.')}
            </Text>
            <TextInput
              accessibilityLabel={t('email')}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={(value) => {
                setEmail(value);
                setMessage(null);
              }}
              placeholder={t('email')}
              placeholderTextColor={placeholderColor}
              returnKeyType="send"
              onSubmitEditing={sendCode}
              style={styles.input}
              value={email}
            />
          </>
        ) : null}

        {step === 'code' ? (
          <>
            <Text style={styles.intro}>
              {t('Type the code from the letter sent to {email}. You can also just open the link in the letter on this phone.', {
                email: email.trim(),
              })}
            </Text>
            <TextInput
              accessibilityLabel={t('Code from the letter')}
              autoComplete="one-time-code"
              keyboardType="number-pad"
              maxLength={10}
              onChangeText={(value) => {
                setCode(value);
                setMessage(null);
              }}
              placeholder="123456"
              placeholderTextColor={placeholderColor}
              returnKeyType="done"
              onSubmitEditing={checkCode}
              style={[styles.input, styles.codeInput]}
              textContentType="oneTimeCode"
              value={code}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={sendCode}
              style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}>
              <Text style={styles.linkText}>{t('Send the letter again')}</Text>
            </Pressable>
          </>
        ) : null}

        {step === 'password' || step === 'done' ? (
          <>
            <Text style={styles.intro}>{t('Come up with a new password for your account.')}</Text>
            <TextInput
              accessibilityLabel={t('New password')}
              autoCapitalize="none"
              autoComplete="new-password"
              onChangeText={(value) => {
                setPassword(value);
                setMessage(null);
              }}
              placeholder={t('New password')}
              placeholderTextColor={placeholderColor}
              secureTextEntry
              style={styles.input}
              textContentType="newPassword"
              value={password}
            />
            <Text style={styles.hint}>{t('at least 8 characters\nat least 1 digit (0-9)')}</Text>
            <TextInput
              accessibilityLabel={t('repeat password')}
              autoCapitalize="none"
              autoComplete="new-password"
              onChangeText={(value) => {
                setRepeatedPassword(value);
                setMessage(null);
              }}
              placeholder={t('repeat password')}
              placeholderTextColor={placeholderColor}
              returnKeyType="done"
              onSubmitEditing={savePassword}
              secureTextEntry
              style={styles.input}
              textContentType="newPassword"
              value={repeatedPassword}
            />
          </>
        ) : null}

        {message ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.message, message.tone === 'error' ? styles.messageError : styles.messageInfo]}>
            {message.text}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || step === 'done' }}
          disabled={busy || step === 'done'}
          onPress={step === 'email' ? sendCode : step === 'code' ? checkCode : savePassword}
          style={({ pressed }) => [styles.mainButton, (pressed || busy) && styles.pressed]}>
          <Text style={styles.saveButtonText}>
            {busy
              ? t('working...')
              : step === 'email'
                ? t('Send code')
                : step === 'code'
                  ? t('Check code')
                  : t('Save new password')}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const baseStyles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    maxWidth: 402,
    alignSelf: 'center',
    backgroundColor: '#171717',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#222222',
  },
  backArrow: {
    marginTop: -4,
    color: '#FFAA45',
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 40,
  },
  title: {
    flex: 1,
    color: '#F3F0EB',
    fontSize: 22,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  intro: {
    color: '#D2CCC4',
    fontSize: 15,
    lineHeight: 22,
  },
  input: {
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: '#222222',
    color: '#F28C28',
    fontSize: 17,
  },
  codeInput: {
    fontSize: 22,
    letterSpacing: 6,
    textAlign: 'center',
  },
  hint: {
    marginTop: -6,
    marginLeft: 16,
    color: '#999999',
    fontSize: 13,
    lineHeight: 19,
  },
  linkButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  linkText: {
    color: '#F28C28',
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  message: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: '#222222',
    color: '#F3F0EB',
    fontSize: 14,
    lineHeight: 19,
  },
  messageError: {
    borderColor: '#63322D',
  },
  messageInfo: {
    borderColor: '#49321F',
  },
  mainButton: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    borderRadius: 25,
    backgroundColor: '#F28C28',
  },
  saveButtonText: {
    color: '#171717',
    fontSize: 17,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
});
