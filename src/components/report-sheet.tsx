import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { SymbolView } from 'expo-symbols';
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { APP_ICONS } from '@/components/app-icons';
import { SoundPressable as Pressable } from '@/components/sound-pressable';

import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { useI18n } from '@/components/language-provider';
import type { TranslationKey } from '@/lib/i18n';
import {
  REPORT_REASONS,
  blockPlayer,
  reportContent,
  type ReportContentType,
  type ReportReason,
} from '@/lib/moderation';

// SCRUM-65: "Report" sheet for an entry, a battle, a message or a player (avatar / nickname).

export type ReportTarget = {
  contentType: ReportContentType;
  contentId?: string;
  targetUserId?: string;
  /** Nickname of the author, shown in the sheet and in "Also block". */
  targetName: string;
};

const REASON_LABELS: Record<ReportReason, TranslationKey> = {
  sexual: 'Sexual content (18+)',
  harassment: 'Insults or harassment',
  violence: 'Violence or hate',
  spam: 'Spam or scam',
  stolen: 'Someone else’s photo',
  other: 'Something else',
};

const SUBJECT_LABELS: Record<ReportContentType, TranslationKey> = {
  entry: 'Entry',
  battle: 'Battle',
  message: 'Message',
  avatar: 'Avatar',
  profile: 'Nickname',
};

type ReportSheetProps = {
  target: ReportTarget | null;
  /** For a player: let the reporter pick what is wrong (avatar or nickname). */
  subjects?: ReportContentType[];
  onClose: () => void;
  /** Called after the player was blocked, so the screen can reload. */
  onBlocked?: (playerId: string) => void;
  /** Called after a report was sent, so the screen can reload. */
  onReported?: () => void;
};

export function ReportSheet({ target, subjects, onClose, onBlocked, onReported }: ReportSheetProps) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const [subject, setSubject] = useState<ReportContentType | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<'' | 'sent' | 'already'>('');

  const subjectsRef = useRef(subjects);
  subjectsRef.current = subjects;
  useEffect(() => {
    // A new target opens a clean sheet.
    setSubject(subjectsRef.current?.[0] ?? null);
    setReason(null);
    setDetails('');
    setAlsoBlock(false);
    setError('');
    setDone('');
  }, [target]);

  const contentType = subject ?? target?.contentType ?? 'profile';
  const canBlock = Boolean(target?.targetUserId);

  const send = async () => {
    if (!target || !reason) {
      return;
    }
    setSending(true);
    setError('');
    try {
      const result = await reportContent({
        contentType,
        contentId: contentType === 'avatar' || contentType === 'profile' ? undefined : target.contentId,
        targetUserId: target.targetUserId,
        reason,
        details: reason === 'other' ? details : undefined,
      });
      if (alsoBlock && target.targetUserId) {
        await blockPlayer(target.targetUserId);
        onBlocked?.(target.targetUserId);
      }
      setDone(result);
      onReported?.();
    } catch (sendError) {
      console.error('Failed to send report:', sendError);
      const message =
        sendError && typeof sendError === 'object' && 'message' in sendError
          ? String((sendError as { message: unknown }).message).toLowerCase()
          : '';
      setError(
        message.includes('too many')
          ? t('Too many reports. Please wait a little and try again.')
          : t('Could not send the report. Please try again.')
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal animationType="fade" transparent visible={target !== null} onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Close')}
              onPress={onClose}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>

            {done ? (
              <View style={styles.doneBox}>
                <Text style={styles.title}>
                  {done === 'already' ? t('You already reported this') : t('Thank you!')}
                </Text>
                <Text style={styles.text}>
                  {t('Moderators will check it. You will no longer see this content.')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onClose}
                  style={({ pressed }) => [styles.sendButton, pressed && styles.pressed]}>
                  <Text style={styles.saveButtonText}>{t('Done')}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Text style={styles.title}>{t('Report')}</Text>
                <Text style={styles.text}>{target?.targetName ?? ''}</Text>

                {subjects && subjects.length > 1 ? (
                  <>
                    <Text style={styles.label}>{t('What is wrong?')}</Text>
                    <View style={styles.chips}>
                      {subjects.map((item) => (
                        <Pressable
                          key={item}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: subject === item }}
                          onPress={() => setSubject(item)}
                          style={[styles.chip, subject === item && styles.chipSelected]}>
                          <Text style={[styles.chipText, subject === item && styles.selectedOptionText]}>
                            {t(SUBJECT_LABELS[item])}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : null}

                <Text style={styles.label}>{t('Reason')}</Text>
                <View style={styles.reasons}>
                  {REPORT_REASONS.map((item) => (
                    <Pressable
                      key={item}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: reason === item }}
                      onPress={() => setReason(item)}
                      style={[styles.reason, reason === item && styles.reasonSelected]}>
                      <View style={[styles.radio, reason === item && styles.radioSelected]} />
                      <Text style={styles.reasonText}>{t(REASON_LABELS[item])}</Text>
                    </Pressable>
                  ))}
                </View>

                {reason === 'other' ? (
                  <TextInput
                    accessibilityLabel={t('Tell us what is wrong')}
                    maxLength={500}
                    multiline
                    onChangeText={setDetails}
                    placeholder={t('Tell us what is wrong')}
                    placeholderTextColor={themeColor('#999999', mode)}
                    style={styles.details}
                    value={details}
                  />
                ) : null}

                {canBlock ? (
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: alsoBlock }}
                    onPress={() => setAlsoBlock((value) => !value)}
                    style={styles.blockRow}>
                    <View style={[styles.checkbox, alsoBlock && styles.checkboxChecked]}>
                      {alsoBlock ? (
                        <SymbolView
                          name={APP_ICONS.check}
                          size={13}
                          tintColor={mode === 'light' ? '#FFFFFF' : '#171717'}
                        />
                      ) : null}
                    </View>
                    <Text style={styles.blockText}>
                      {t('Also block {name}: you will not see them and they cannot message you', {
                        name: target?.targetName ?? '',
                      })}
                    </Text>
                  </Pressable>
                ) : null}

                {error ? <Text style={styles.error}>{error}</Text> : null}

                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !reason || sending }}
                  disabled={!reason || sending}
                  onPress={send}
                  style={({ pressed }) => [
                    styles.sendButton,
                    (!reason || sending) && styles.sendDisabled,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.saveButtonText}>{sending ? t('Sending…') : t('Send report')}</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

type OpenReport = (target: ReportTarget, subjects?: ReportContentType[]) => void;
const ReportContext = createContext<OpenReport>(() => {});

/** One report sheet for a whole screen; any component below opens it with useReport(). */
export function ReportProvider({
  children,
  onChanged,
}: PropsWithChildren<{ onChanged?: () => void }>) {
  const [state, setState] = useState<{ target: ReportTarget; subjects?: ReportContentType[] } | null>(
    null
  );
  const open = useCallback<OpenReport>((target, subjects) => setState({ target, subjects }), []);
  return (
    <ReportContext.Provider value={open}>
      {children}
      <ReportSheet
        target={state?.target ?? null}
        subjects={state?.subjects}
        onClose={() => setState(null)}
        onBlocked={() => onChanged?.()}
        onReported={() => onChanged?.()}
      />
    </ReportContext.Provider>
  );
}

export function useReport() {
  return useContext(ReportContext);
}

/** Small flag button that opens the report sheet. */
export function ReportButton({
  onPress,
  label,
  onMedia,
}: {
  onPress: () => void;
  label: string;
  /** Darker round background so the flag is visible on top of a photo. */
  onMedia?: boolean;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.flagButton, onMedia && styles.flagOnMedia, pressed && styles.pressed]}>
      <SymbolView
        name={APP_ICONS.flag}
        size={14}
        tintColor={onMedia ? '#FFFFFF' : themeColor('#999999', mode)}
      />
    </Pressable>
  );
}

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sheet: {
    width: '100%',
    maxWidth: 402,
    maxHeight: '88%',
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: '#202020',
  },
  closeButton: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 1,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#2B2B2B',
  },
  closeText: {
    marginTop: -2,
    color: '#AAA39A',
    fontSize: 24,
  },
  title: {
    color: '#F3F0EB',
    fontSize: 20,
    fontWeight: '700',
  },
  text: {
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 14,
    lineHeight: 20,
  },
  label: {
    marginTop: 16,
    marginBottom: 8,
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
  },
  chips: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 16,
  },
  chipSelected: {
    borderColor: '#F28C28',
    backgroundColor: '#F28C28',
  },
  chipText: {
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
  },
  selectedOptionText: {
    color: '#171717',
  },
  reasons: {
    gap: 6,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#2B2B2B',
  },
  reasonSelected: {
    backgroundColor: '#3A2919',
  },
  radio: {
    width: 18,
    height: 18,
    borderWidth: 2,
    borderColor: '#777777',
    borderRadius: 9,
  },
  radioSelected: {
    borderWidth: 6,
    borderColor: '#F28C28',
  },
  reasonText: {
    flex: 1,
    color: '#F3F0EB',
    fontSize: 15,
  },
  details: {
    minHeight: 70,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 14,
    color: '#F3F0EB',
    fontSize: 15,
    textAlignVertical: 'top',
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  checkbox: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#777777',
    borderRadius: 7,
  },
  checkboxChecked: {
    borderColor: '#F28C28',
    backgroundColor: '#F28C28',
  },
  blockText: {
    flex: 1,
    color: '#D2CCC4',
    fontSize: 13,
    lineHeight: 18,
  },
  error: {
    marginTop: 12,
    color: '#D47A62',
    fontSize: 13,
  },
  sendButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    borderRadius: 24,
    backgroundColor: '#F28C28',
  },
  sendDisabled: {
    opacity: 0.45,
  },
  saveButtonText: {
    color: '#171717',
    fontSize: 16,
    fontWeight: '700',
  },
  doneBox: {
    gap: 6,
    paddingTop: 4,
  },
  flagButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  flagOnMedia: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  pressed: {
    opacity: 0.7,
  },
});
