import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

import { APP_ICONS } from '@/components/app-icons';
import { SoundPressable as Pressable } from '@/components/sound-pressable';
import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { useI18n } from '@/components/language-provider';
import { getLocale } from '@/lib/i18n';
import { acknowledgeWarning, type PlayerStatus } from '@/lib/moderation';
import { supabase } from '@/lib/supabase';

// SCRUM-66: what a punished player sees.

function formatDate(value: string) {
  return new Date(value).toLocaleString(getLocale(), {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Full screen instead of the app while the player is banned. */
export function BanNotice({ ban }: { ban: NonNullable<PlayerStatus['ban']> }) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const [leaving, setLeaving] = useState(false);

  return (
    <View style={styles.banScreen}>
      <View style={styles.banIcon}>
        <SymbolView name={APP_ICONS.ban} size={44} tintColor={themeColor('#B84235', mode)} />
      </View>
      <Text accessibilityRole="header" style={styles.banTitle}>
        {t('Your account is blocked')}
      </Text>
      <Text style={styles.banText}>
        {ban.endsAt
          ? t('Until {date}', { date: formatDate(ban.endsAt) })
          : t('Until a moderator reviews it')}
      </Text>
      <View style={styles.reasonBox}>
        <Text style={styles.reasonLabel}>{t('Reason')}</Text>
        <Text style={styles.reasonText}>{ban.reason}</Text>
      </View>
      <Text style={styles.banHint}>
        {t('While blocked you cannot create battles, submit entries, vote or send messages. If you think this is a mistake, contact the team on GitHub.')}
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={leaving}
        onPress={async () => {
          setLeaving(true);
          await supabase.auth.signOut().catch(() => {});
          router.replace('/');
        }}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.saveButtonText}>{t('Log out')}</Text>
      </Pressable>
    </View>
  );
}

/** Shows moderator warnings one by one until the player confirms them. */
export function WarningNotice({
  warnings,
  onSeen,
}: {
  warnings: PlayerStatus['warnings'];
  onSeen: (id: string) => void;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const warning = warnings[0];

  return (
    <Modal animationType="fade" transparent visible={Boolean(warning)} onRequestClose={() => {}}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.banIcon}>
            <SymbolView name={APP_ICONS.warning} size={42} tintColor={themeColor('#F28C28', mode)} />
          </View>
          <Text style={styles.banTitle}>{t('Warning from a moderator')}</Text>
          {warning ? <Text style={styles.reasonText}>{warning.reason}</Text> : null}
          <Text style={styles.banHint}>
            {t('Please follow the community rules. Next time the account can be blocked.')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (warning) {
                void acknowledgeWarning(warning.id);
                onSeen(warning.id);
              }
            }}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.saveButtonText}>{t('I understand')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  banScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 28,
    backgroundColor: '#171717',
  },
  banIcon: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: 52,
    height: 52,
  },
  banTitle: {
    color: '#F3F0EB',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  banText: {
    color: '#F5A047',
    fontSize: 15,
    textAlign: 'center',
  },
  reasonBox: {
    alignSelf: 'stretch',
    gap: 4,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#222222',
  },
  reasonLabel: {
    color: '#999999',
    fontSize: 12,
  },
  reasonText: {
    color: '#F3F0EB',
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  banHint: {
    color: '#AAA39A',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  button: {
    alignSelf: 'stretch',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    borderRadius: 24,
    backgroundColor: '#F28C28',
  },
  saveButtonText: {
    color: '#171717',
    fontSize: 16,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  sheet: {
    width: '100%',
    maxWidth: 360,
    gap: 12,
    padding: 22,
    borderRadius: 26,
    backgroundColor: '#202020',
  },
  pressed: {
    opacity: 0.7,
  },
});
