import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { BattleMedia } from '@/components/battle-media';
import { useI18n } from '@/components/language-provider';
import { getLocale, type TranslationKey } from '@/lib/i18n';
import {
  getActivity,
  getModerationQueue,
  getPlayerSanctions,
  isModerator,
  liftSanction,
  punishPlayer,
  resolveReport,
  type ActivityItem,
  type ModerationReport,
  type Penalty,
  type ReportReason,
  type Sanction,
} from '@/lib/moderation';

// SCRUM-66: the Moderation screen, only for moderators (the database checks it too).

type Tab = 'reports' | 'activity' | 'bans';

const REASON_LABELS: Record<ReportReason, TranslationKey> = {
  sexual: 'Sexual content (18+)',
  harassment: 'Insults or harassment',
  violence: 'Violence or hate',
  spam: 'Spam or scam',
  stolen: 'Someone else’s photo',
  other: 'Something else',
};

const CONTENT_LABELS: Record<string, TranslationKey> = {
  entry: 'Entry',
  battle: 'Battle',
  message: 'Message',
  avatar: 'Avatar',
  profile: 'Nickname',
};

const ACTION_LABELS: Record<string, TranslationKey> = {
  signed_up: 'signed up',
  battle_created: 'created a battle',
  battle_ended: 'ended a battle',
  entry_submitted: 'submitted an entry',
  voted: 'voted',
  message_sent: 'sent a message to',
  report_sent: 'sent a report',
  player_blocked: 'blocked',
  nickname_changed: 'changed nickname',
  warned: 'got a warning',
  banned: 'got banned',
  report_resolved: 'resolved a report',
  sanction_lifted: 'lifted a ban',
};

const PENALTIES: { id: Penalty; label: TranslationKey }[] = [
  { id: 'warning', label: 'Warning' },
  { id: 'ban_24h', label: 'Ban 24 h' },
  { id: 'ban_7d', label: 'Ban 7 days' },
  { id: 'ban_forever', label: 'Ban forever' },
];

function formatWhen(value: string) {
  return new Date(value).toLocaleString(getLocale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ModerationScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('reports');
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [bans, setBans] = useState<Sanction[]>([]);
  const [player, setPlayer] = useState<{ id: string; name: string } | null>(null);
  const [playerSanctions, setPlayerSanctions] = useState<Sanction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    isModerator().then(setAllowed);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'reports') {
        setReports(await getModerationQueue());
      } else if (tab === 'activity') {
        const [items, sanctions] = await Promise.all([
          getActivity(player?.id),
          player ? getPlayerSanctions(player.id) : Promise.resolve([]),
        ]);
        setActivity(items);
        setPlayerSanctions(sanctions);
      } else {
        setBans(await getPlayerSanctions(null));
      }
    } catch (loadError) {
      console.error('Failed to load moderation data:', loadError);
      setError(t('Could not load. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  }, [player, t, tab]);

  useEffect(() => {
    if (allowed) {
      void load();
    }
  }, [allowed, load]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/feed');
    }
  };

  const openPlayer = (id: string | null, name: string | null) => {
    if (!id) {
      return;
    }
    setPlayer({ id, name: name ?? '?' });
    setTab('activity');
  };

  return (
    <View style={styles.screen}>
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
        <Text accessibilityRole="header" style={styles.title}>
          {t('Moderation')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Refresh')}
          hitSlop={8}
          onPress={() => void load()}
          style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}>
          <Text style={styles.refreshText}>↻</Text>
        </Pressable>
      </View>

      {allowed === false ? (
        <Text style={styles.empty}>{t('Only moderators can open this screen.')}</Text>
      ) : (
        <>
          <View style={styles.tabs}>
            {(['reports', 'activity', 'bans'] as const).map((item) => (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === item }}
                onPress={() => setTab(item)}
                style={[styles.tab, tab === item && styles.tabSelected]}>
                <Text style={[styles.tabText, tab === item && styles.selectedOptionText]}>
                  {item === 'reports'
                    ? t('Reports')
                    : item === 'activity'
                      ? t('Activity')
                      : t('Bans')}
                </Text>
              </Pressable>
            ))}
          </View>

          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
            keyboardShouldPersistTaps="handled">
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {loading ? <Text style={styles.empty}>{t('Loading…')}</Text> : null}

            {tab === 'reports' && !loading ? (
              reports.length === 0 ? (
                <Text style={styles.empty}>{t('No open reports. All clean!')}</Text>
              ) : (
                reports.map((report) => (
                  <ReportCard
                    key={report.reportId}
                    report={report}
                    onOpenPlayer={openPlayer}
                    onDone={() => void load()}
                  />
                ))
              )
            ) : null}

            {tab === 'activity' && !loading ? (
              <>
                {player ? (
                  <View style={styles.playerHeader}>
                    <Text style={styles.playerName}>{player.name}</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPlayer(null)}
                      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
                      <Text style={styles.chipText}>{t('All players')} ×</Text>
                    </Pressable>
                  </View>
                ) : null}
                {player ? (
                  <>
                    <PunishPanel
                      playerId={player.id}
                      playerName={player.name}
                      onDone={() => void load()}
                    />
                    {playerSanctions.map((sanction) => (
                      <SanctionRow key={sanction.id} sanction={sanction} onDone={() => void load()} />
                    ))}
                  </>
                ) : null}
                {activity.length === 0 ? (
                  <Text style={styles.empty}>{t('Nothing here yet.')}</Text>
                ) : (
                  activity.map((item) => (
                    <View key={item.id} style={styles.logRow}>
                      <Text style={styles.logTime}>{formatWhen(item.createdAt)}</Text>
                      <Text style={styles.logText}>
                        <Text
                          onPress={() => openPlayer(item.userId, item.nickname)}
                          style={styles.logPlayer}>
                          {item.nickname ?? '?'}
                        </Text>{' '}
                        {ACTION_LABELS[item.action] ? t(ACTION_LABELS[item.action]) : item.action}
                        {item.targetName ? (
                          <Text
                            onPress={() =>
                              item.targetType === 'player'
                                ? openPlayer(item.targetId, item.targetName)
                                : undefined
                            }
                            style={item.targetType === 'player' ? styles.logPlayer : undefined}>
                            {' '}
                            {item.targetName}
                          </Text>
                        ) : null}
                        {typeof item.details.reason === 'string' ? ` · ${item.details.reason}` : ''}
                        {typeof item.details.vote === 'string' ? ` · ${item.details.vote}` : ''}
                        {item.action === 'nickname_changed'
                          ? ` · ${String(item.details.from ?? '')} → ${String(item.details.to ?? '')}`
                          : ''}
                      </Text>
                    </View>
                  ))
                )}
              </>
            ) : null}

            {tab === 'bans' && !loading ? (
              bans.length === 0 ? (
                <Text style={styles.empty}>{t('Nobody is banned right now.')}</Text>
              ) : (
                bans.map((sanction) => (
                  <SanctionRow
                    key={sanction.id}
                    sanction={sanction}
                    showName
                    onOpenPlayer={openPlayer}
                    onDone={() => void load()}
                  />
                ))
              )
            ) : null}
          </ScrollView>
        </>
      )}
    </View>
  );
}

function ReportCard({
  report,
  onOpenPlayer,
  onDone,
}: {
  report: ModerationReport;
  onOpenPlayer: (id: string, name: string) => void;
  onDone: () => void;
}) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [punishing, setPunishing] = useState(false);

  const decide = async (decision: 'dismiss' | 'remove') => {
    setBusy(true);
    setError('');
    try {
      await resolveReport(report.reportId, decision);
      onDone();
    } catch {
      setError(t('Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, report.reason === 'sexual' && styles.cardUrgent]}>
      <View style={styles.cardTop}>
        <Text style={[styles.badge, report.reason === 'sexual' && styles.badgeUrgent]}>
          {t(REASON_LABELS[report.reason])}
        </Text>
        <Text style={styles.cardMeta}>
          {t(CONTENT_LABELS[report.contentType] ?? 'Entry')} · {formatWhen(report.createdAt)}
        </Text>
      </View>

      <Text style={styles.cardLine}>
        {t('Author')}:{' '}
        <Text onPress={() => onOpenPlayer(report.targetUserId, report.targetName)} style={styles.logPlayer}>
          {report.targetName}
        </Text>
        {report.playerBanned ? ` · ${t('banned')}` : ''}
      </Text>
      <Text style={styles.cardLine}>
        {t('Reported by')}:{' '}
        <Text onPress={() => onOpenPlayer(report.reporterId, report.reporterName)} style={styles.logPlayer}>
          {report.reporterName}
        </Text>
      </Text>
      <Text style={styles.cardMeta}>
        {t('Reports on this content: {count}', { count: report.reportsOnContent })} ·{' '}
        {t('on this player: {count}', { count: report.reportsOnPlayer })}
        {report.contentHidden ? ` · ${t('hidden')}` : ''}
      </Text>
      {report.details ? <Text style={styles.cardQuote}>“{report.details}”</Text> : null}

      {report.previewUrl ? (
        <BattleMedia
          source={report.previewUrl}
          mediaType={/\.(mp4|mov|webm|3gp)$/i.test(report.previewUrl) ? 'video' : 'image'}
          style={styles.preview}
        />
      ) : null}
      {report.previewText ? <Text style={styles.cardQuote}>{report.previewText}</Text> : null}
      {!report.previewUrl && !report.previewText ? (
        <Text style={styles.cardMeta}>{t('The content was already removed.')}</Text>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void decide('dismiss')}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
          <Text style={styles.actionText}>{t('All fine, show it')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void decide('remove')}
          style={({ pressed }) => [styles.actionButton, styles.actionDanger, pressed && styles.pressed]}>
          <Text style={[styles.actionText, styles.actionDangerText]}>{t('Remove')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => setPunishing((value) => !value)}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
          <Text style={styles.actionText}>{t('Punish')}</Text>
        </Pressable>
      </View>

      {punishing ? (
        <PunishPanel
          playerId={report.targetUserId}
          playerName={report.targetName}
          reportId={report.reportId}
          defaultReason={t(REASON_LABELS[report.reason])}
          onDone={async () => {
            // the content is removed together with the punishment
            await resolveReport(report.reportId, 'remove').catch(() => {});
            setPunishing(false);
            onDone();
          }}
        />
      ) : null}
    </View>
  );
}

function PunishPanel({
  playerId,
  playerName,
  reportId,
  defaultReason = '',
  onDone,
}: {
  playerId: string;
  playerName: string;
  reportId?: string;
  defaultReason?: string;
  onDone: () => void | Promise<void>;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const [reason, setReason] = useState(defaultReason);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const punish = async (penalty: Penalty) => {
    if (!reason.trim()) {
      setMessage(t('Write the reason first.'));
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await punishPlayer(playerId, penalty, reason.trim(), reportId);
      setMessage(t('Done: {name} was punished.', { name: playerName }));
      await onDone();
    } catch (punishError) {
      const text =
        punishError && typeof punishError === 'object' && 'message' in punishError
          ? String((punishError as { message: unknown }).message)
          : '';
      setMessage(
        text.includes('moderators cannot')
          ? t('Moderators cannot be punished.')
          : t('Could not save. Please try again.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.punishPanel}>
      <Text style={styles.cardLine}>{t('Punish {name}', { name: playerName })}</Text>
      <TextInput
        accessibilityLabel={t('Reason the player will see')}
        maxLength={300}
        onChangeText={setReason}
        placeholder={t('Reason the player will see')}
        placeholderTextColor={themeColor('#999999', mode)}
        style={styles.input}
        value={reason}
      />
      <View style={styles.actions}>
        {PENALTIES.map((penalty) => (
          <Pressable
            key={penalty.id}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void punish(penalty.id)}
            style={({ pressed }) => [
              styles.actionButton,
              penalty.id !== 'warning' && styles.actionDanger,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.actionText, penalty.id !== 'warning' && styles.actionDangerText]}>
              {t(penalty.label)}
            </Text>
          </Pressable>
        ))}
      </View>
      {message ? <Text style={styles.cardMeta}>{message}</Text> : null}
    </View>
  );
}

function SanctionRow({
  sanction,
  showName,
  onOpenPlayer,
  onDone,
}: {
  sanction: Sanction;
  showName?: boolean;
  onOpenPlayer?: (id: string, name: string) => void;
  onDone: () => void;
}) {
  const styles = useThemedStyles(baseStyles);
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  const lift = async () => {
    setBusy(true);
    try {
      await liftSanction(sanction.id);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, sanction.needsReview && styles.cardUrgent]}>
      <View style={styles.cardTop}>
        <Text style={[styles.badge, sanction.kind === 'ban' && styles.badgeUrgent]}>
          {sanction.kind === 'ban' ? t('Ban') : t('Warning')}
        </Text>
        <Text style={styles.cardMeta}>{formatWhen(sanction.createdAt)}</Text>
      </View>
      {showName ? (
        <Text
          onPress={() => onOpenPlayer?.(sanction.userId, sanction.nickname)}
          style={[styles.cardLine, styles.logPlayer]}>
          {sanction.nickname}
        </Text>
      ) : null}
      <Text style={styles.cardLine}>{sanction.reason}</Text>
      <Text style={styles.cardMeta}>
        {sanction.kind === 'ban'
          ? sanction.endsAt
            ? t('until {date}', { date: formatWhen(sanction.endsAt) })
            : t('until a moderator lifts it')
          : ''}
        {sanction.automatic ? ` · ${t('automatic')}` : sanction.moderatorName ? ` · ${sanction.moderatorName}` : ''}
        {sanction.needsReview ? ` · ${t('needs review')}` : ''}
        {sanction.kind === 'ban' && !sanction.active ? ` · ${t('not active')}` : ''}
      </Text>
      {sanction.kind === 'ban' && sanction.active ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void lift()}
          style={({ pressed }) => [styles.actionButton, styles.liftButton, pressed && styles.pressed]}>
          <Text style={styles.actionText}>{t('Lift the ban')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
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
  refreshButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#222222',
  },
  refreshText: {
    color: '#F28C28',
    fontSize: 20,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 10,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#222222',
  },
  tabSelected: {
    backgroundColor: '#F28C28',
  },
  tabText: {
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
  },
  selectedOptionText: {
    color: '#171717',
  },
  content: {
    gap: 12,
    paddingHorizontal: 20,
  },
  empty: {
    marginTop: 24,
    color: '#AAA39A',
    fontSize: 15,
    textAlign: 'center',
  },
  error: {
    color: '#D47A62',
    fontSize: 14,
  },
  card: {
    gap: 6,
    padding: 14,
    borderWidth: 1,
    borderColor: '#38302A',
    borderRadius: 18,
    backgroundColor: '#202020',
  },
  cardUrgent: {
    borderColor: '#B84235',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#3A2919',
    color: '#F5A047',
    fontSize: 12,
    fontWeight: '700',
  },
  badgeUrgent: {
    backgroundColor: '#63322D',
    color: '#FFD5B8',
  },
  cardMeta: {
    color: '#999999',
    fontSize: 12,
    lineHeight: 17,
  },
  cardLine: {
    color: '#F3F0EB',
    fontSize: 14,
    lineHeight: 20,
  },
  cardQuote: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#2B2B2B',
    color: '#D2CCC4',
    fontSize: 14,
    lineHeight: 20,
  },
  preview: {
    width: '100%',
    height: 220,
    borderRadius: 14,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 14,
  },
  actionDanger: {
    borderColor: '#63322D',
    backgroundColor: '#2C1E1D',
  },
  actionText: {
    color: '#F28C28',
    fontSize: 13,
    fontWeight: '700',
  },
  actionDangerText: {
    color: '#E07A6A',
  },
  liftButton: {
    alignSelf: 'flex-start',
  },
  punishPanel: {
    gap: 8,
    marginTop: 6,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#2B2B2B',
  },
  input: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 12,
    color: '#F3F0EB',
    fontSize: 14,
  },
  playerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  playerName: {
    color: '#F3F0EB',
    fontSize: 18,
    fontWeight: '700',
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#222222',
  },
  chipText: {
    color: '#AAA39A',
    fontSize: 13,
  },
  logRow: {
    gap: 2,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#2B2B2B',
  },
  logTime: {
    color: '#888888',
    fontSize: 11,
  },
  logText: {
    color: '#D2CCC4',
    fontSize: 14,
    lineHeight: 20,
  },
  logPlayer: {
    color: '#F28C28',
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
});
