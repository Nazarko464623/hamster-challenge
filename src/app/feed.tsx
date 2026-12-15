import { SymbolView } from 'expo-symbols';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { PlayerSettings } from '@/components/player-settings';
import {
  clearPlayerAvatar,
  getPlayerAvatar,
  getPlayerAvatarState,
  getPlayerTags,
  isUsableAvatarUri,
  persistPickedAvatar,
  savePlayerAvatar,
  savePlayerTags,
  syncAvatarWithAuthUser,
} from '@/lib/player-settings';
import { themeColor, useAppTheme, useThemedStyles } from '@/components/app-theme-provider';
import { BattleMedia } from '@/components/battle-media';
import type { PickedMediaAsset } from '@/lib/media-upload';
import { useI18n } from '@/components/language-provider';
import { BanNotice, WarningNotice } from '@/components/ban-notice';
import { ReportButton, ReportProvider, useReport } from '@/components/report-sheet';
import { getMyStatus, type PlayerStatus } from '@/lib/moderation';
import {
  BattleClosedError,
  addBattleEntry,
  endBattle,
  getBattleStatus,
  getBattleStatusLabel,
  getBattleTimeLeft,
  getBattleStandings,
  getBattleWinners,
  getMineData,
  getSharedBattles,
  setBattlePinned,
  setPinnedBattleEntry,
  setBattleEntryVote,
  type BattleVoteType,
  type BattleStatus as BattleStage,
  type UserBattle,
  type UserBattleEntry,
  type PinnedBattleEntry,
} from '@/lib/battles';
import {
  getActiveLeaderboard,
  getPlayerBattleStats,
  touchPlayerActivity,
  type PlayerBattleStats,
} from '@/lib/player-battle-stats';
import {
  getDirectMessages,
  getMessagingSnapshot,
  markDirectMessagesRead,
  sendDirectMessage,
  subscribeToMessages,
  type ChatContact,
  type DirectMessage,
} from '@/lib/messages';
import {
  categoryLabel,
  formatBattleTime,
  formatPlayers,
  formatPoints,
  getLocale,
  t,
  type TranslationKey,
} from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { playSound } from '@/lib/sounds';
import { APP_ICONS, BattleCategoryIcon } from '@/components/app-icons';
import { SoundPressable as Pressable } from '@/components/sound-pressable';

const feedTabs = [
  {
    id: 'challenges',
    label: 'Challenges',
    symbol: { ios: 'trophy', android: 'emoji_events', web: 'emoji_events' },
  },
  {
    id: 'home',
    label: 'Home',
  },
  {
    id: 'create',
    label: 'Create',
    symbol: { ios: 'plus', android: 'add', web: 'add' },
  },
  {
    id: 'messages',
    label: 'Messages',
  },
  {
    id: 'profile',
    label: 'Profile',
  },
] as const satisfies readonly { id: string; label: TranslationKey; symbol?: object }[];

type FeedTabId = (typeof feedTabs)[number]['id'];
type BattleStatus = 'live' | 'ended' | 'mine';
type BattleCategory = 'All' | 'Sports' | 'Art' | 'Photo';

type BattleNotificationIcon = 'flagCheckered' | 'like' | 'trophy';

type BattleNotification = {
  id: string;
  icon: BattleNotificationIcon;
  title: string;
  body: string;
};

const battleCategories: BattleCategory[] = ['All', 'Sports', 'Art', 'Photo'];

function getBattleNotifications(battles: UserBattle[]): BattleNotification[] {
  return battles
    .flatMap((battle) => {
      const entries = battle.entries ?? [];
      const ownEntries = entries.filter((entry) => entry.isMine);
      const winners = getBattleWinners(entries);
      const notifications: BattleNotification[] = [];

      if (battle.status === 'ended' && battle.joined) {
        notifications.push({
          id: `${battle.id}:ended`,
          icon: 'flagCheckered',
          title: t('Battle ended'),
          body: t('{title} has ended.', { title: battle.title }),
        });
      }

      const likes = ownEntries.reduce((total, entry) => total + entry.likes, 0);
      if (likes > 0) {
        notifications.push({
          id: `${battle.id}:likes`,
          icon: 'like',
          title: t('Your entry received likes'),
          body: t('{count} likes on your entry in {title}.', { count: likes, title: battle.title }),
        });
      }

      if (battle.status === 'ended' && winners.some((entry) => entry.isMine)) {
        notifications.push({
          id: `${battle.id}:victory`,
          icon: 'trophy',
          title: t('You won a battle'),
          body: t('You won {title}.', { title: battle.title }),
        });
      }

      return notifications;
    })
    .slice(0, 12);
}

const POINTS_MILESTONES = [25, 50, 100, 250, 500, 1000];

function getBattlePointsScale(points: number) {
  const safePoints = Math.max(0, points);
  let min = 0;
  let max = POINTS_MILESTONES[POINTS_MILESTONES.length - 1];

  const milestoneIndex = POINTS_MILESTONES.findIndex((milestone) => safePoints < milestone);
  if (milestoneIndex === 0) {
    min = 0;
    max = POINTS_MILESTONES[0];
  } else if (milestoneIndex > 0) {
    min = POINTS_MILESTONES[milestoneIndex - 1];
    max = POINTS_MILESTONES[milestoneIndex];
  } else {
    const step = 500;
    min = Math.floor(safePoints / step) * step;
    max = min + step;
  }

  const span = Math.max(1, max - min);
  const rawPercent = ((safePoints - min) / span) * 100;
  const progressPercent =
    safePoints <= min ? 0 : Math.min(100, Math.max(4, Math.round(rawPercent)));

  return { min, max, progressPercent };
}

export default function FeedScreen() {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  // Re-renders the whole feed (all tabs below) when the language changes in Settings.
  useI18n();
  const [activeTab, setActiveTab] = useState<FeedTabId>('home');
  const [battleStatus, setBattleStatus] = useState<BattleStatus>('live');
  const [pinnedBattleIds, setPinnedBattleIds] = useState<string[]>([]);
  const [pinnedEntries, setPinnedEntries] = useState<PinnedBattleEntry[]>([]);
  const [createdBattles, setCreatedBattles] = useState<UserBattle[]>([]);
  const [sharedBattles, setSharedBattles] = useState<UserBattle[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [savedDisplayName, setSavedDisplayName] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [userTags, setUserTags] = useState<string>('');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const avatarMutationVersionRef = useRef(0);
  const checkedPendingPickerRef = useRef(false);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { nickname } = useLocalSearchParams<{ nickname?: string }>();
  const displayName =
    savedDisplayName ??
    (typeof nickname === 'string' && nickname.trim() ? nickname.trim() : 'Player');

  const loadBattles = useCallback(async () => {
    const battles = await getSharedBattles(displayName);
    const mineData = await getMineData(displayName);
    const availableIds = new Set(battles.map((battle) => battle.id));
    return {
      battles,
      pinnedIds: mineData.pinnedIds.filter((id) => availableIds.has(id)),
      pinnedEntries: mineData.pinnedEntries,
      createdBattles: mineData.createdBattles.filter((battle) => availableIds.has(battle.id)),
    };
  }, [displayName]);
  const applyBattleSnapshot = useCallback(
    (snapshot: Awaited<ReturnType<typeof loadBattles>>) => {
      setSharedBattles(snapshot.battles);
      setPinnedBattleIds(snapshot.pinnedIds);
      setPinnedEntries(snapshot.pinnedEntries);
      setCreatedBattles(snapshot.createdBattles);
    },
    []
  );

  useEffect(() => {
    let active = true;
    const startAvatarVersion = avatarMutationVersionRef.current;

    const loadUserState = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const sessionUser = sessionData.session?.user ?? null;

        let resolvedName = displayName;
        const hasUrlNickname = typeof nickname === 'string' && nickname.trim().length > 0;
        if (sessionUser && !savedDisplayName && !hasUrlNickname) {
          const metaNickname = sessionUser.user_metadata?.nickname;
          const fallbackName =
            typeof metaNickname === 'string' && metaNickname.trim()
              ? metaNickname.trim()
              : sessionUser.email?.split('@')[0]?.trim();
          if (fallbackName && fallbackName !== 'Player') {
            resolvedName = fallbackName;
            if (active) {
              setSavedDisplayName(fallbackName);
            }
          }
        }

        if (active && sessionUser?.id) {
          setCurrentUserId(sessionUser.id);
          void touchPlayerActivity().catch((error) => {
            console.error('Failed to update profile activity:', error);
          });
        }

        const [savedTags, localAvatarState] = await Promise.all([
          getPlayerTags(resolvedName),
          getPlayerAvatarState(resolvedName, sessionUser?.id),
        ]);

        if (!active) {
          return;
        }

        if (savedTags) {
          setUserTags(savedTags);
        }

        if (avatarMutationVersionRef.current === startAvatarVersion) {
          if (localAvatarState?.cleared) {
            setUserAvatar(null);
          } else if (localAvatarState?.uri) {
            setUserAvatar(localAvatarState.uri);
          } else {
            const sessionAvatar = sessionUser?.user_metadata?.avatar_url;
            if (isUsableAvatarUri(sessionAvatar)) {
              setUserAvatar(sessionAvatar);
              void savePlayerAvatar(sessionAvatar, resolvedName, sessionUser?.id);
            }
          }
        }

        const { data: userData } = await supabase.auth.getUser();
        const user = userData.user ?? sessionUser;

        if (!active) {
          return;
        }

        if (Platform.OS === 'android' && !checkedPendingPickerRef.current) {
          checkedPendingPickerRef.current = true;
          const pending = await ImagePicker.getPendingResultAsync();
          if (pending && 'canceled' in pending && !pending.canceled && pending.assets?.[0]?.uri) {
            avatarMutationVersionRef.current += 1;
            const pendingVersion = avatarMutationVersionRef.current;
            const pendingAsset = pending.assets[0];
            if (active) {
              setUserAvatar(pendingAsset.uri);
            }
            const persisted = await persistPickedAvatar(pendingAsset, resolvedName, user?.id);
            if (active && avatarMutationVersionRef.current === pendingVersion && persisted) {
              setUserAvatar(persisted);
            }
            return;
          }
        }

        if (!user) {
          return;
        }

        setCurrentUserId(user.id);
        const meta = user.user_metadata;

        if (typeof meta?.profile_tags === 'string' && meta.profile_tags) {
          setUserTags(meta.profile_tags);
          void savePlayerTags(meta.profile_tags, resolvedName);
        }

        if (avatarMutationVersionRef.current !== startAvatarVersion) {
          return;
        }

        const syncedAvatar = await syncAvatarWithAuthUser(user, resolvedName);
        if (active && avatarMutationVersionRef.current === startAvatarVersion) {
          setUserAvatar(syncedAvatar);
        }
      } catch (err) {
        console.warn('Could not load player profile state:', err);
      }
    };

    void loadUserState();

    void loadBattles()
      .then((snapshot) => {
        if (active) {
          applyBattleSnapshot(snapshot);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to load battles:', error);
      });
    return () => {
      active = false;
    };
  }, [applyBattleSnapshot, displayName, loadBattles, nickname, savedDisplayName]);

  // Bans and warnings from moderators (SCRUM-66).
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>({ ban: null, warnings: [] });
  useEffect(() => {
    if (!currentUserId) {
      return;
    }
    let active = true;
    getMyStatus(currentUserId).then((status) => {
      if (active) {
        setPlayerStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  // Reload after a report or a block (SCRUM-65): reported and blocked content disappears.
  const [contentVersion, setContentVersion] = useState(0);
  const reloadAfterModeration = useCallback(() => {
    setContentVersion((version) => version + 1);
    void loadBattles()
      .then(applyBattleSnapshot)
      .catch((error: unknown) => {
        console.error('Failed to refresh battles:', error);
      });
  }, [applyBattleSnapshot, loadBattles]);

  const handlePickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      base64: true,
    });

    if (!result.canceled && result.assets?.[0]?.uri) {
      const asset = result.assets[0];
      avatarMutationVersionRef.current += 1;
      const mutationVersion = avatarMutationVersionRef.current;

      setUserAvatar(asset.uri);

      try {
        const persistedUri = await persistPickedAvatar(asset, displayName, currentUserId);
        if (avatarMutationVersionRef.current === mutationVersion && persistedUri) {
          setUserAvatar(persistedUri);
        }
      } catch (err) {
        console.warn('Could not persist selected avatar:', err);
      }
    }
  };

  const handleRemoveAvatar = async () => {
    avatarMutationVersionRef.current += 1;
    setUserAvatar(null);
    try {
      await clearPlayerAvatar(displayName, currentUserId);
    } catch (err) {
      console.warn('Could not clear avatar:', err);
    }
  };

  const handleTabPress = (tabId: FeedTabId) => {
    if (tabId === 'create') {
      router.push({ pathname: '/create', params: { nickname: displayName } });
      return;
    }

    setActiveTab(tabId);
  };

  const handleJoinBattle = async (
    battleId: string,
    artwork: string | PickedMediaAsset,
    mediaType: 'image' | 'video'
  ) => {
    const entry = await addBattleEntry(battleId, artwork, mediaType, displayName);
    setPinnedBattleIds((current) => [...new Set([...current, battleId])]);
    await setBattlePinned(displayName, battleId, true);
    setCreatedBattles((current) =>
      current.map((battle) =>
        battle.id === battleId
          ? {
              ...battle,
              joined: true,
              players: battle.players + 1,
              entries: [...(battle.entries ?? []), entry],
            }
          : battle
      )
    );
    setSharedBattles((current) =>
      current.map((battle) =>
        battle.id === battleId
          ? {
              ...battle,
              joined: true,
              players: battle.players + 1,
              entries: [...(battle.entries ?? []), entry],
            }
          : battle
      )
    );
    return entry;
  };

  const handleSetEntryVote = async (entry: UserBattleEntry, vote: BattleVoteType) => {
    const nextVote = entry.myVote === vote ? null : vote;
    await setBattleEntryVote(entry.id, nextVote);
    const updateEntries = (battle: UserBattle): UserBattle => ({
      ...battle,
      entries: battle.entries?.map((item) => {
        if (item.id !== entry.id) {
          return item;
        }
        const likes = item.likes + (nextVote === 'like' ? 1 : 0) - (item.myVote === 'like' ? 1 : 0);
        const dislikes =
          item.dislikes +
          (nextVote === 'dislike' ? 1 : 0) -
          (item.myVote === 'dislike' ? 1 : 0);
        return { ...item, likes, dislikes, score: likes - dislikes, myVote: nextVote };
      }),
    });
    setCreatedBattles((current) => current.map(updateEntries));
    setSharedBattles((current) => current.map(updateEntries));
  };

  // SCRUM-75: the host ends the battle now; the results are counted from the current votes.
  const handleEndBattle = async (battle: UserBattle) => {
    const endsAt = await endBattle(battle.id);
    const markEnded = (item: UserBattle): UserBattle =>
      item.id === battle.id ? { ...item, endsAt, status: 'ended' } : item;
    setCreatedBattles((current) => current.map(markEnded));
    setSharedBattles((current) => current.map(markEnded));
    void loadBattles()
      .then(applyBattleSnapshot)
      .catch((error: unknown) => {
        console.error('Failed to refresh battles:', error);
      });
  };

  const handleTogglePinnedEntry = async (entry: PinnedBattleEntry, pinned: boolean) => {
    await setPinnedBattleEntry(displayName, entry, pinned);
    setPinnedEntries((current) =>
      pinned
        ? [entry, ...current.filter((item) => item.id !== entry.id)]
        : current.filter((item) => item.id !== entry.id)
    );
  };

  if (playerStatus.ban) {
    return (
      <View style={styles.screen}>
        <StatusBar hidden />
        <BanNotice ban={playerStatus.ban} />
      </View>
    );
  }

  return (
    <ReportProvider onChanged={reloadAfterModeration}>
    <View style={styles.screen}>
      <StatusBar hidden />
      <WarningNotice
        warnings={playerStatus.warnings}
        onSeen={(id) =>
          setPlayerStatus((status) => ({
            ...status,
            warnings: status.warnings.filter((warning) => warning.id !== id),
          }))
        }
      />

      {activeTab === 'challenges' ? (
        <LeaderboardContent
          displayName={displayName}
          userAvatar={userAvatar}
          currentUserId={currentUserId}
        />
      ) : activeTab === 'messages' ? (
        <ChatContent displayName={displayName} userAvatar={userAvatar} refreshKey={contentVersion} />
      ) : activeTab === 'profile' ? (
        showSettings ? (
          <PlayerSettings
            displayName={displayName}
            initialTags={userTags}
            onClose={() => setShowSettings(false)}
            onNameSaved={setSavedDisplayName}
            onTagsSaved={setUserTags}
          />
        ) : (
          <ProfileContent
            displayName={displayName}
            currentUserId={currentUserId}
            tags={userTags}
            userAvatar={userAvatar}
            pinnedEntries={pinnedEntries}
            onTogglePinnedEntry={handleTogglePinnedEntry}
            onPickAvatar={handlePickAvatar}
            onRemoveAvatar={handleRemoveAvatar}
            onOpenSettings={() => setShowSettings(true)}
          />
        )
      ) : (
        <HomeContent
          topInset={insets.top}
          status={battleStatus}
          onStatusChange={setBattleStatus}
          pinnedBattleIds={pinnedBattleIds}
          pinnedEntries={pinnedEntries}
          createdBattles={createdBattles}
          sharedBattles={sharedBattles}
          onJoinBattle={handleJoinBattle}
          onSetEntryVote={handleSetEntryVote}
          onToggleEntryPin={handleTogglePinnedEntry}
          onEndBattle={handleEndBattle}
          currentUserId={currentUserId}
          displayName={displayName}
          userAvatar={userAvatar}
        />
      )}

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {feedTabs.map((tab) => {
          const isActive = activeTab === tab.id;

          return (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityLabel={t(tab.label)}
              accessibilityState={{ selected: isActive }}
              onPress={() => handleTabPress(tab.id)}
              style={styles.tabButton}>
              {tab.id === 'create' ? (
                <View style={styles.createButton}>
                  <Svg width={34} height={34} viewBox="0 0 48 48" accessibilityLabel={t('Create')}>
                    <Path
                      d="M24 13v22M13 24h22"
                      fill="none"
                      stroke={mode === 'light' ? '#FFFFFF' : '#171717'}
                      strokeLinecap="round"
                      strokeWidth={3.5}
                    />
                  </Svg>
                </View>
              ) : (
                <LineIcon type={tab.id} active={isActive} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
    </ReportProvider>
  );
}

function isBattleLive(battle: UserBattle, now: number) {
  return getBattleStatus(battle, now) !== 'ended';
}

function BattleStageBadge({ stage }: { stage: BattleStage }) {
  const styles = useThemedStyles(baseStyles);
  return (
    <View
      accessibilityLabel={t('Status: {status}', { status: getBattleStatusLabel(stage) })}
      style={[
        styles.battleStageBadge,
        stage === 'active' && styles.battleStageBadgeActive,
        stage === 'ended' && styles.battleStageBadgeEnded,
      ]}>
      <View
        style={[
          styles.battleStageDot,
          stage === 'active' && styles.battleStageDotActive,
          stage === 'ended' && styles.battleStageDotEnded,
        ]}
      />
      <Text
        style={[
          styles.battleStageText,
          stage === 'active' && styles.battleStageTextActive,
          stage === 'ended' && styles.battleStageTextEnded,
        ]}>
        {getBattleStatusLabel(stage)}
      </Text>
    </View>
  );
}

function dedupeBattles(battles: UserBattle[]) {
  return [...new Map(battles.map((battle) => [battle.id, battle])).values()];
}

function UserAvatar({
  name,
  uri,
  size = 40,
  style,
}: {
  name: string;
  uri?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { mode } = useAppTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const initial = (name.trim()[0] || 'P').toUpperCase();
  const fontSize = Math.round(size * 0.44);
  const loadFailed = Boolean(uri && failedUri === uri);

  if (uri && !loadFailed) {
    return (
      <Image
        key={uri}
        source={{ uri }}
        contentFit="cover"
        onError={() => setFailedUri(uri)}
        accessibilityLabel={t('{name} avatar', { name })}
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: mode === 'light' ? '#E8F3FA' : '#202020',
          },
          style as StyleProp<ImageStyle>,
        ]}
      />
    );
  }

  const backgroundColor = mode === 'light' ? '#208AEF' : '#F28C28';
  const textColor = mode === 'light' ? '#FFFFFF' : '#1E1E1E';

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}>
      <Text
        style={{
          color: textColor,
          fontSize,
          fontWeight: '800',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        {initial}
      </Text>
    </View>
  );
}

function LeaderboardContent({
  displayName,
  userAvatar,
  currentUserId,
}: {
  displayName: string;
  userAvatar?: string | null;
  currentUserId: string | null;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const [period, setPeriod] = useState<'week' | 'all-time'>('week');
  const [players, setPlayers] = useState<PlayerBattleStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadLeaderboard = async () => {
      try {
        const result = await getActiveLeaderboard(period);
        if (active) {
          setPlayers(result);
          setError('');
        }
      } catch {
        if (active) {
          setError(t('Could not load the leaderboard. Please try again later.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void loadLeaderboard();
    return () => {
      active = false;
    };
  }, [period]);

  const getPoints = (player: PlayerBattleStats) =>
    period === 'week' ? player.weeklyPoints : player.points;
  const rankedPlayers = players.map((player, index) => ({
    ...player,
    rank: index + 1,
    score: getPoints(player),
    color:
      index === 0
        ? themeColor('#F28C28', mode)
        : index === 1
          ? themeColor('#FFC477', mode)
          : '#A8A8A8',
  }));
  const topPlayers = rankedPlayers.slice(0, 3);
  const otherPlayers = rankedPlayers.slice(3);
  const currentPlayer = rankedPlayers.find((player) => player.id === currentUserId);
  const podiumPlayers = [topPlayers[1], topPlayers[0], topPlayers[2]].filter(
    (player): player is (typeof topPlayers)[number] => Boolean(player)
  );

  return (
    <ScrollView
      style={styles.contentScroll}
      contentContainerStyle={styles.leaderboardContent}
      showsVerticalScrollIndicator={false}>
      <View style={styles.pageHeading}>
        <Text style={styles.pageTitle}>{t('Leaderboard')}</Text>
        <Text style={styles.pageSubtitle}>{t('A little friendly competition')}</Text>
      </View>

      <View style={styles.periodSwitch}>
        <PeriodButton
          title={t('This week')}
          selected={period === 'week'}
          onPress={() => {
            if (period !== 'week') {
              setLoading(true);
              setPeriod('week');
            }
          }}
        />
        <PeriodButton
          title={t('All time')}
          selected={period === 'all-time'}
          onPress={() => {
            if (period !== 'all-time') {
              setLoading(true);
              setPeriod('all-time');
            }
          }}
        />
      </View>

      {error ? <Text style={styles.leaderboardMessage}>{error}</Text> : null}
      {loading ? <Text style={styles.leaderboardMessage}>{t('Loading leaderboard…')}</Text> : null}
      {!loading && !error && topPlayers.length === 0 ? (
        <Text style={styles.leaderboardMessage}>{t('No active players yet.')}</Text>
      ) : null}
      <View style={styles.podium}>
        {podiumPlayers.map((player) => (
          <View
            key={player.id}
            style={[
              styles.podiumColumn,
              player.rank === 1 ? styles.winnerColumn : styles.runnerUpColumn,
            ]}>
            <View
              style={[
                styles.podiumAvatar,
                { backgroundColor: player.color },
                player.rank === 1 && styles.winnerAvatar,
              ]}>
              <Text style={styles.podiumInitial}>{player.nickname.slice(0, 1)}</Text>
            </View>
            <Text style={styles.podiumName} numberOfLines={1}>
              {player.nickname}
            </Text>
            <Text style={styles.podiumScore}>{formatPoints(player.score)}</Text>
            <View
              style={[
                styles.podiumStep,
                player.rank === 1 ? styles.firstPlaceStep : styles.otherPlaceStep,
              ]}>
              <Text style={styles.podiumRank}>{player.rank}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.yourRankCard}>
        <View style={styles.rankNumber}>
          <Text style={styles.rankNumberText}>
            {currentPlayer ? `#${currentPlayer.rank}` : '—'}
          </Text>
        </View>
        <UserAvatar name={displayName} uri={userAvatar} size={38} style={{ marginRight: 10 }} />
        <View style={styles.rankPlayer}>
          <Text style={styles.rankPlayerName} numberOfLines={1}>
            {displayName} <Text style={styles.youLabel}>· {t('You')}</Text>
          </Text>
          <Text style={styles.rankPlayerSubtext}>
            {loading
              ? t('Loading your rank…')
              : error
                ? t('Leaderboard unavailable')
                : currentPlayer
                  ? t('Active in the last 30 days')
                  : t('Not on the active leaderboard')}
          </Text>
        </View>
        <Text style={styles.rankPoints}>{formatPoints(currentPlayer?.score ?? 0)}</Text>
      </View>

      <Text style={styles.listHeading}>{t('Active players')}</Text>
      <View style={styles.rankingList}>
        {otherPlayers.map((player, index) => (
          <View
            key={player.id}
            style={[
              styles.rankingRow,
              index === otherPlayers.length - 1 && styles.rankingRowLast,
            ]}>
            <Text style={styles.rankingPlace}>{player.rank}</Text>
            <View style={styles.rankingAvatar}>
              <Text style={styles.rankingInitial}>{player.nickname.slice(0, 1)}</Text>
            </View>
            <Text style={styles.rankingName}>{player.nickname}</Text>
            <Text style={styles.rankingScore}>{formatPoints(player.score)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function HomeContent({
  topInset,
  status,
  onStatusChange,
  pinnedBattleIds,
  pinnedEntries,
  createdBattles,
  sharedBattles,
  onJoinBattle,
  onSetEntryVote,
  onToggleEntryPin,
  onEndBattle,
  currentUserId,
  displayName,
  userAvatar,
}: {
  topInset: number;
  status: BattleStatus;
  onStatusChange: (status: BattleStatus) => void;
  pinnedBattleIds: string[];
  pinnedEntries: PinnedBattleEntry[];
  createdBattles: UserBattle[];
  sharedBattles: UserBattle[];
  onJoinBattle: (
    battleId: string,
    artwork: string | PickedMediaAsset,
    mediaType: 'image' | 'video'
  ) => Promise<UserBattleEntry>;
  onSetEntryVote: (entry: UserBattleEntry, vote: BattleVoteType) => Promise<void>;
  onToggleEntryPin: (entry: PinnedBattleEntry, pinned: boolean) => Promise<void>;
  onEndBattle: (battle: UserBattle) => Promise<void>;
  currentUserId: string | null;
  displayName: string;
  userAvatar?: string | null;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const [selectedCategory, setSelectedCategory] = useState<BattleCategory>('All');
  const [now, setNow] = useState(() => Date.now());
  const [participationBattle, setParticipationBattle] = useState<UserBattle | null>(null);
  const [participationError, setParticipationError] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const previousNotificationCountRef = useRef<number | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const createdAndSharedBattles = dedupeBattles([...createdBattles, ...sharedBattles]);
  const notifications = getBattleNotifications(createdAndSharedBattles);
  useEffect(() => {
    const previousCount = previousNotificationCountRef.current;
    if (previousCount !== null && notifications.length > previousCount) {
      void playSound('bell');
    }
    previousNotificationCountRef.current = notifications.length;
  }, [notifications.length]);
  const userLiveBattles = createdAndSharedBattles.filter((battle) => isBattleLive(battle, now));
  const userEndedBattles = createdAndSharedBattles.filter((battle) => !isBattleLive(battle, now));
  const endedBattlesWithWinner = userEndedBattles.filter(
    (battle) => getBattleWinners(battle.entries ?? []).length > 0
  );
  const allLiveBattles = userLiveBattles;
  const visibleLiveBattles =
    selectedCategory === 'All'
      ? allLiveBattles
      : allLiveBattles.filter((battle) => battle.category === selectedCategory);
  const mineLiveBattles = userLiveBattles.filter(
    (battle) => pinnedBattleIds.includes(battle.id)
  );
  const mineEndedBattles = userEndedBattles.filter((battle) => pinnedBattleIds.includes(battle.id));
  const mineBattles = dedupeBattles([...mineLiveBattles, ...mineEndedBattles, ...createdBattles]);
  const visibleBattles =
    status === 'live'
      ? visibleLiveBattles
      : status === 'ended'
        ? endedBattlesWithWinner
        : mineBattles;

  const chooseParticipationArtwork = async (source: 'camera' | 'gallery') => {
    if (!participationBattle) {
      return;
    }

    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setParticipationError(
        source === 'camera'
          ? t('Camera permission is needed to take a photo.')
          : t('Media library permission is needed to choose a photo or video.')
      );
      return;
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, base64: true })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images', 'videos'],
            quality: 0.85,
            base64: true,
          });
    if (result.canceled) {
      return;
    }

    try {
      const asset = result.assets[0];
      await onJoinBattle(
        participationBattle.id,
        asset,
        asset.type === 'video' ? 'video' : 'image'
      );
      setParticipationBattle(null);
      setParticipationError(null);
    } catch (error) {
      if (error instanceof BattleClosedError) {
        setParticipationError(t('Entries are closed. This battle is already in voting.'));
        return;
      }
      console.error('Failed to add battle entry:', error);
      setParticipationError(t('Could not upload your entry. Please try again.'));
    }
  };

  return (
    <>
      <ScrollView
      style={styles.contentScroll}
      contentContainerStyle={[
        styles.battlesContent,
        { paddingTop: Math.max(topInset, 20) + 10 },
      ]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.battlesHeader}>
        <View style={styles.battlesHeaderTitleRow}>
          <UserAvatar name={displayName} uri={userAvatar} size={36} />
          <Text style={styles.battlesTitle}>{t('Battles')}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Notifications')}
          accessibilityState={{ expanded: notificationsOpen }}
          onPress={() => setNotificationsOpen(true)}
          style={styles.notificationsButton}>
          <SymbolView
            name={{ ios: 'bell.fill', android: 'notifications', web: 'notifications' }}
            size={20}
            tintColor={themeColor('#F3F0EB', mode, 'tintColor')}
          />
          {notifications.length > 0 && (
            <View style={styles.notificationsBadge}>
              <Text style={styles.notificationsBadgeText}>
                {notifications.length > 9 ? '9+' : notifications.length}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      <Modal
        animationType="fade"
        transparent
        visible={notificationsOpen}
        onRequestClose={() => setNotificationsOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Close notifications')}
          onPress={() => setNotificationsOpen(false)}
          style={styles.notificationsOverlay}>
          <Pressable onPress={(event) => event.stopPropagation()} style={styles.notificationsMenu}>
            <View style={styles.notificationsMenuHeader}>
              <Text style={styles.notificationsMenuTitle}>{t('Notifications')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Close notifications')}
                onPress={() => setNotificationsOpen(false)}
                style={styles.notificationsCloseButton}>
                <Text style={styles.notificationsCloseText}>×</Text>
              </Pressable>
            </View>
            {notifications.length === 0 ? (
              <Text style={styles.notificationsEmpty}>{t('No notifications yet')}</Text>
            ) : (
              notifications.map((notification) => (
                <View key={notification.id} style={styles.notificationRow}>
                  <View style={styles.notificationIcon}>
                    <SymbolView
                      name={APP_ICONS[notification.icon]}
                      size={18}
                      tintColor={themeColor('#F28C28', mode)}
                    />
                  </View>
                  <View style={styles.notificationCopy}>
                    <Text style={styles.notificationTitle}>{notification.title}</Text>
                    <Text style={styles.notificationBody}>{notification.body}</Text>
                  </View>
                </View>
              ))
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <View style={styles.battleFilters}>
        {(['live', 'ended', 'mine'] as const).map((filter) => {
          const selected = status === filter;
          const title = filter === 'live' ? t('Live') : filter === 'ended' ? t('Ended') : t('Mine');
          return (
            <Pressable
              key={filter}
              accessibilityRole="button"
              accessibilityLabel={t('{filter} battles', { filter: title })}
              accessibilityState={{ selected }}
              onPress={() => onStatusChange(filter)}
              style={[styles.battleFilter, selected && styles.selectedBattleFilter]}>
              <Text
                style={[
                  styles.battleFilterText,
                  selected && styles.selectedBattleFilterText,
                ]}>
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {status === 'live' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.battleCategoryFilters}>
          {battleCategories.map((category) => {
            const selected = selectedCategory === category;
            return (
              <Pressable
                key={category}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSelectedCategory(category)}
                style={[styles.battleCategoryFilter, selected && styles.selectedBattleCategoryFilter]}>
                {category !== 'All' && (
                  <BattleCategoryIcon
                    category={category}
                    size={13}
                    tintColor={selected ? (mode === 'light' ? '#FFFFFF' : '#171717') : themeColor('#AAA39A', mode)}
                  />
                )}
                <Text
                  style={[
                    styles.battleCategoryFilterText,
                    selected && styles.selectedBattleCategoryFilterText,
                  ]}>
                  {categoryLabel(category)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {status === 'live' && visibleBattles.length === 0 && (
        <View style={styles.emptyMineCard}>
          <Text style={styles.emptyMineTitle}>{t('No live battles')}</Text>
          <Text style={styles.emptyMineText}>{t('Create a battle or check back later.')}</Text>
        </View>
      )}
      {status === 'ended' && visibleBattles.length === 0 && (
        <View style={styles.emptyMineCard}>
          <Text style={styles.emptyMineTitle}>{t('No completed battles')}</Text>
          <Text style={styles.emptyMineText}>{t('No ended battles with a winner yet.')}</Text>
        </View>
      )}
      {status === 'mine' && visibleBattles.length === 0 && (
        <View style={styles.emptyMineCard}>
          <Text style={styles.emptyMineTitle}>{t('Your Mine is empty')}</Text>
          <Text style={styles.emptyMineText}>{t('Pin battles you want to find quickly, or create your own.')}</Text>
        </View>
      )}
      {visibleBattles.map((battle) => (
        <BattleCard
          key={battle.id}
          battle={battle}
          now={now}
          pinnedEntries={pinnedEntries}
          displayName={displayName}
          userAvatar={userAvatar}
          onToggleEntryPin={onToggleEntryPin}
          onPressJoin={(selectedBattle) => {
            setParticipationError(null);
            setParticipationBattle(selectedBattle);
          }}
          onSetEntryVote={onSetEntryVote}
          onEndBattle={
            currentUserId && battle.ownerId === currentUserId ? onEndBattle : undefined
          }
        />
      ))}
      </ScrollView>

      <Modal
        animationType="fade"
        transparent
        visible={participationBattle !== null}
        onRequestClose={() => {
          setParticipationBattle(null);
          setParticipationError(null);
        }}>
        <View style={styles.participationOverlay}>
          <View style={styles.participationSheet}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Cancel joining battle')}
              onPress={() => {
                setParticipationBattle(null);
                setParticipationError(null);
              }}
              style={({ pressed }) => [styles.closeParticipationButton, pressed && { opacity: 0.75 }]}>
              <Text style={styles.closeParticipationText}>×</Text>
            </Pressable>
            <Text style={styles.participationTitle}>{t('Add your entry')}</Text>
            <Text style={styles.participationSubtitle}>{participationBattle?.title}</Text>
            {participationError && (
              <Text accessibilityRole="alert" style={styles.participationError}>{participationError}</Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Take a photo')}
              onPress={() => chooseParticipationArtwork('camera')}
              style={({ pressed }) => [styles.participationAction, pressed && { opacity: 0.75 }]}>
              <SymbolView name={APP_ICONS.camera} size={22} tintColor={themeColor('#F28C28', mode)} />
              <Text style={styles.participationActionText}>{t('Camera')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Choose from gallery')}
              onPress={() => chooseParticipationArtwork('gallery')}
              style={({ pressed }) => [styles.participationAction, pressed && { opacity: 0.75 }]}>
              <SymbolView name={APP_ICONS.gallery} size={22} tintColor={themeColor('#F28C28', mode)} />
              <Text style={styles.participationActionText}>{t('Photo or video from gallery')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

function BattleEntries({
  entries,
  battleId,
  battleTitle,
  pinnedEntries,
  onToggleEntryPin,
  onSetVote,
}: {
  entries: UserBattleEntry[];
  battleId: string;
  battleTitle: string;
  pinnedEntries: PinnedBattleEntry[];
  onToggleEntryPin: (entry: PinnedBattleEntry, pinned: boolean) => Promise<void>;
  onSetVote: (entry: UserBattleEntry, vote: BattleVoteType) => Promise<void>;
}) {
  const styles = useThemedStyles(baseStyles);

  return (
    <View style={styles.entriesSection}>
      <Text style={styles.entriesHeading}>{t('Players’ entries')} · {entries.length}</Text>
      <ScrollView
        horizontal
        contentContainerStyle={styles.entriesList}
        showsHorizontalScrollIndicator={false}>
        {entries.map((entry) => {
          const pinnedEntry: PinnedBattleEntry = {
            id: entry.id,
            battleId,
            battleTitle,
            creator: entry.creator,
            mediaUrl: entry.mediaUrl,
            mediaType: entry.mediaType,
          };
          return (
            <BattleEntryCard
              key={entry.id}
              entry={entry}
              pinned={pinnedEntries.some((item) => item.id === entry.id)}
              onTogglePin={(pinned) => onToggleEntryPin(pinnedEntry, pinned)}
              onSetVote={onSetVote}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

function BattleEntryCard({
  entry,
  pinned,
  onTogglePin,
  onSetVote,
}: {
  entry: UserBattleEntry;
  pinned: boolean;
  onTogglePin: (pinned: boolean) => Promise<void>;
  onSetVote: (entry: UserBattleEntry, vote: BattleVoteType) => Promise<void>;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const [votePending, setVotePending] = useState(false);
  const [voteError, setVoteError] = useState(false);
  const [pinPending, setPinPending] = useState(false);
  const [pinError, setPinError] = useState(false);
  const isLocalEntry = entry.id.startsWith('local-');
  const canVote = !entry.isMine && !isLocalEntry;
  const report = useReport();

  const setVote = async (vote: BattleVoteType) => {
    setVotePending(true);
    setVoteError(false);
    try {
      await onSetVote(entry, vote);
    } catch (error) {
      console.error('Failed to vote on battle entry:', error);
      setVoteError(true);
    } finally {
      setVotePending(false);
    }
  };

  const togglePin = async () => {
    setPinPending(true);
    setPinError(false);
    try {
      await onTogglePin(!pinned);
    } catch (error) {
      console.error('Failed to update pinned battle entry:', error);
      setPinError(true);
    } finally {
      setPinPending(false);
    }
  };

  return (
    <View style={styles.entryCard}>
      <View style={styles.entryMediaFrame}>
        <BattleMedia
          fallback={
            <View style={styles.entryMediaFallback}>
              <SymbolView
                name={entry.mediaType === 'video' ? APP_ICONS.video : APP_ICONS.photo}
                size={26}
                tintColor={themeColor('#AAA39A', mode)}
              />
              <Text style={styles.entryMediaFallbackText}>{t('Media preview')}</Text>
            </View>
          }
          mediaType={entry.mediaType}
          source={entry.mediaUrl}
          style={styles.entryMedia}
        />
        <PinEntryButton
          pinned={pinned}
          disabled={pinPending}
          onPress={() => void togglePin()}
          style={styles.entryPinButton}
        />
      </View>
      <View style={styles.entryCreatorRow}>
        <Text numberOfLines={1} style={[styles.entryCreator, styles.entryCreatorName]}>
          {entry.creator}
        </Text>
        {!entry.isMine && entry.creatorId ? (
          <View style={styles.entryReportAction}>
            <ReportButton
              label={t('Report the entry by {name}', { name: entry.creator })}
              onPress={() =>
                report({
                  contentType: 'entry',
                  contentId: entry.id,
                  targetUserId: entry.creatorId,
                  targetName: entry.creator,
                })
              }
            />
          </View>
        ) : null}
      </View>
      {pinError && <Text style={styles.pinError}>{t('Couldn’t save pin')}</Text>}
      {canVote ? (
        <View style={styles.voteChoices}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Like the entry by {name}', { name: entry.creator })}
            accessibilityState={{
              selected: entry.myVote === 'like',
              disabled: votePending,
            }}
            disabled={votePending}
            onPress={() => void setVote('like')}
            style={[styles.voteChoice, entry.myVote === 'like' && styles.likeSelected]}>
            <SymbolView
              name={APP_ICONS.like}
              size={14}
              tintColor={
                entry.myVote === 'like'
                  ? mode === 'light'
                    ? '#FFFFFF'
                    : '#171717'
                  : themeColor('#F3F0EB', mode)
              }
            />
            <Text style={[styles.voteChoiceText, entry.myVote === 'like' && styles.voteSelectedText]}>
              {entry.likes}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Dislike the entry by {name}', { name: entry.creator })}
            accessibilityState={{
              selected: entry.myVote === 'dislike',
              disabled: votePending,
            }}
            disabled={votePending}
            onPress={() => void setVote('dislike')}
            style={[styles.voteChoice, entry.myVote === 'dislike' && styles.dislikeSelected]}>
            <SymbolView
              name={APP_ICONS.dislike}
              size={14}
              tintColor={entry.myVote === 'dislike' ? '#FFFFFF' : themeColor('#F3F0EB', mode)}
            />
            <Text
              style={[
                styles.voteChoiceText,
                entry.myVote === 'dislike' && styles.voteSelectedText,
                entry.myVote === 'dislike' && styles.dislikeSelectedText,
              ]}>
              {entry.dislikes}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View
          accessibilityLabel={`${entry.likes} likes, ${entry.dislikes} dislikes`}
          style={styles.voteChoices}>
          <View style={styles.readOnlyVotePill}>
            <SymbolView name={APP_ICONS.like} size={14} tintColor={themeColor('#F28C28', mode)} />
            <Text style={styles.readOnlyVoteText}>{entry.likes}</Text>
          </View>
          <View style={styles.readOnlyVotePill}>
            <SymbolView name={APP_ICONS.dislike} size={14} tintColor={themeColor('#AAA39A', mode)} />
            <Text style={styles.readOnlyVoteText}>{entry.dislikes}</Text>
          </View>
        </View>
      )}
      {voteError && <Text style={styles.voteError}>{t('Couldn’t save vote')}</Text>}
    </View>
  );
}

function getBattleDescription(battle: UserBattle, stage: BattleStage) {
  const customRules = battle.rules?.trim();
  if (customRules) {
    return customRules;
  }
  if (stage === 'open') {
    return t('Submit your best shot or clip before entries close and earn community votes.');
  }
  if (stage === 'active') {
    return t('Entries are locked. Swipe through submissions and vote for the best one.');
  }
  return t('Voting has wrapped up. Check out the winning entry and final standings.');
}

function BattleCard({
  battle,
  now,
  pinnedEntries,
  displayName,
  userAvatar,
  onToggleEntryPin,
  onPressJoin,
  onSetEntryVote,
  onEndBattle,
}: {
  battle: UserBattle;
  now: number;
  pinnedEntries: PinnedBattleEntry[];
  displayName: string;
  userAvatar?: string | null;
  onToggleEntryPin: (entry: PinnedBattleEntry, pinned: boolean) => Promise<void>;
  onPressJoin?: (battle: UserBattle) => void;
  onSetEntryVote?: (entry: UserBattleEntry, vote: BattleVoteType) => Promise<void>;
  /** Only for the host's own battles (SCRUM-75). */
  onEndBattle?: (battle: UserBattle) => Promise<void>;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const report = useReport();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const handleConfirmEnd = async () => {
    if (!onEndBattle || ending) {
      return;
    }
    setEnding(true);
    setEndError(null);
    try {
      await onEndBattle(battle);
      setConfirmEnd(false);
    } catch (error) {
      console.error('Failed to end the battle:', error);
      setEndError(t('Could not end the battle. Try again.'));
    } finally {
      setEnding(false);
    }
  };

  const stage = getBattleStatus(battle, now);
  const battleOwner =
    typeof battle.owner === 'string' && battle.owner.trim() ? battle.owner.trim() : 'Player';
  const winners = getBattleWinners(battle.entries ?? []);
  const leadWinner = stage !== 'open' ? (winners[0] ?? null) : null;
  const isShowingWinner = leadWinner !== null;
  const featuredAvatarName = leadWinner ? leadWinner.creator : battleOwner;
  const featuredLabel = leadWinner
    ? winners.length > 1
      ? `${leadWinner.creator} +${winners.length - 1}`
      : leadWinner.creator
    : battleOwner;
  const featuredAvatarUri =
    leadWinner?.isMine || featuredAvatarName === displayName ? userAvatar : undefined;
  const coverSource = leadWinner?.mediaUrl ?? battle.artworkUrl ?? battle.entries?.[0]?.mediaUrl;
  const coverType = leadWinner?.mediaUrl
    ? leadWinner.mediaType
    : battle.artworkUrl
      ? (battle.artworkMediaType ?? 'image')
      : (battle.entries?.[0]?.mediaType ?? 'image');
  const entriesCount = battle.entries?.length ?? 0;
  const totalVotes = (battle.entries ?? []).reduce(
    (sum, entry) => sum + entry.likes + entry.dislikes,
    0
  );
  const description = getBattleDescription(battle, stage);
  const canExpand = description.length > 78;
  const timeSummary = battle.endsAt
    ? getBattleTimeLeft(battle, now) ?? getBattleStatusLabel(stage)
    : formatBattleTime(battle.time);

  const heroFallback = (
    <View style={styles.battleHeroFallback}>
      <View style={styles.battleHeroGlow} />
      <BattleCategoryIcon
        icon={battle.icon}
        category={battle.category}
        size={46}
        tintColor={themeColor('#F28C28', mode)}
      />
    </View>
  );

  return (
    <View style={styles.battleCard}>
      <View style={styles.battleHero}>
        {coverSource ? (
          <BattleMedia
            fallback={heroFallback}
            mediaType={coverType}
            source={coverSource}
            style={styles.battleHeroMedia}
          />
        ) : (
          heroFallback
        )}

        <View style={styles.battleHeroTopRow}>
          <View style={styles.battleHeroIdentity}>
            <View
              accessibilityLabel={
                isShowingWinner
                  ? `${stage === 'ended' ? t('Winner') : t('Leader')}: ${featuredAvatarName}`
                  : t('Host: {name}', { name: battleOwner })
              }
              style={styles.battleAuthorPillWrap}>
              <View
                style={[
                  styles.battleAuthorAvatarRing,
                  mode === 'light' && styles.battleAuthorAvatarRingLight,
                ]}>
                <UserAvatar
                  name={featuredAvatarName}
                  uri={featuredAvatarUri}
                  size={32}
                />
              </View>
              <View
                style={[
                  styles.battleAuthorNamePill,
                  isShowingWinner && styles.battleAuthorNamePillWinner,
                ]}>
                <View style={styles.battleAuthorNameRow}>
                  {isShowingWinner ? (
                    <SymbolView
                      name={APP_ICONS.crown}
                      size={13}
                      tintColor={mode === 'light' ? '#FFFFFF' : '#171717'}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.battleAuthorNameText,
                      isShowingWinner && styles.battleAuthorWinnerText,
                    ]}>
                    {featuredLabel}
                  </Text>
                </View>
              </View>
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.battleHeroTime,
                mode === 'light' && styles.battleHeroTimeLight,
              ]}>
              {timeSummary}
            </Text>
          </View>

          <View style={styles.battleHeroActions}>
            {battle.ownerId && battle.owner !== displayName ? (
              <ReportButton
                onMedia
                label={t('Report the battle {title}', { title: battle.title })}
                onPress={() =>
                  report({
                    contentType: 'battle',
                    contentId: battle.id,
                    targetUserId: battle.ownerId,
                    targetName: battleOwner,
                  })
                }
              />
            ) : null}
          </View>
        </View>

        <View style={styles.battleHeroBottomRow}>
          <View style={styles.battleCategoryOverlay}>
            <BattleCategoryIcon
              icon={battle.icon}
              category={battle.category}
              size={12}
              tintColor={themeColor('#AAA39A', mode)}
            />
            <Text style={styles.battleCategoryOverlayText}>{categoryLabel(battle.category)}</Text>
          </View>
          <BattleStageBadge stage={stage} />
        </View>
      </View>

      <View style={styles.battleCardBody}>
        <Text style={styles.battleTitle}>{battle.title}</Text>

        <Text
          numberOfLines={rulesExpanded ? undefined : 2}
          style={styles.battleDescription}>
          {description}
        </Text>
        {canExpand && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={rulesExpanded ? t('Show less') : t('Show more')}
            onPress={() => setRulesExpanded((prev) => !prev)}
            style={styles.moreLinkButton}>
            <Text style={styles.moreLinkText}>{rulesExpanded ? t('show less') : t('more......')}</Text>
          </Pressable>
        )}

        {stage !== 'ended' && battle.entries && battle.entries.length > 0 && onSetEntryVote && (
          <BattleEntries
            entries={battle.entries}
            battleId={battle.id}
            battleTitle={battle.title}
            pinnedEntries={pinnedEntries}
            onToggleEntryPin={onToggleEntryPin}
            onSetVote={onSetEntryVote}
          />
        )}

        {stage === 'ended' && <BattleResults entries={battle.entries ?? []} />}

        {stage !== 'ended' && onEndBattle ? (
          <View style={styles.endBattleBox}>
            {confirmEnd ? (
              <>
                <Text style={styles.endBattleQuestion}>
                  {t('End the battle now? Voting closes and the winner is counted from the current votes.')}
                </Text>
                <View style={styles.endBattleRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Cancel')}
                    disabled={ending}
                    onPress={() => setConfirmEnd(false)}
                    style={({ pressed }) => [styles.endBattleCancel, pressed && { opacity: 0.75 }]}>
                    <Text style={styles.endBattleCancelText}>{t('Cancel')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Yes, end the battle')}
                    accessibilityState={{ disabled: ending }}
                    disabled={ending}
                    onPress={handleConfirmEnd}
                    style={({ pressed }) => [styles.endBattleConfirm, pressed && { opacity: 0.75 }]}>
                    <Text style={styles.endBattleConfirmText}>
                      {ending ? t('Ending...') : t('Yes, end the battle')}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('End the battle {title}', { title: battle.title })}
                onPress={() => {
                  setEndError(null);
                  setConfirmEnd(true);
                }}
                style={({ pressed }) => [styles.endBattleButton, pressed && { opacity: 0.75 }]}>
                <View style={styles.endBattleButtonContent}>
                  <SymbolView
                    name={APP_ICONS.flagCheckered}
                    size={14}
                    tintColor={themeColor('#F28C28', mode)}
                  />
                  <Text style={styles.endBattleButtonText}>{t('End battle')}</Text>
                </View>
              </Pressable>
            )}
            {endError ? <Text style={styles.endBattleError}>{endError}</Text> : null}
          </View>
        ) : null}

        <View style={styles.battleFooter}>
          <View style={styles.battleFooterStats}>
            <View style={styles.battleFooterStat}>
              <SymbolView
                name={{ ios: 'person.2.fill', android: 'group', web: 'group' }}
                size={15}
                tintColor={themeColor('#AAA39A', mode, 'tintColor')}
              />
              <Text style={styles.battleFooterStatText}>{battle.players}</Text>
            </View>
            <View style={styles.battleFooterStat}>
              <SymbolView
                name={{ ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' }}
                size={15}
                tintColor={themeColor('#F28C28', mode, 'tintColor')}
              />
              <Text style={styles.battleFooterStatText}>
                {totalVotes > 0 ? totalVotes : entriesCount}
              </Text>
            </View>
            {battle.joined && stage !== 'open' && (
              <View style={styles.battleJoinedWrap}>
                <SymbolView name={APP_ICONS.check} size={12} tintColor={themeColor('#F5A047', mode)} />
                <Text style={styles.battleJoined}>{t('In')}</Text>
              </View>
            )}
          </View>
          {stage === 'open' && onPressJoin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                battle.joined
                  ? t('Entry submitted for {title}', { title: battle.title })
                  : t('Join {title}', { title: battle.title })
              }
              accessibilityState={{ disabled: Boolean(battle.joined) }}
              disabled={Boolean(battle.joined)}
              onPress={() => onPressJoin(battle)}
              style={({ pressed }) => [
                styles.battleJoinButton,
                battle.joined && styles.joinedBattleButton,
                pressed && { opacity: 0.75 },
              ]}>
              {battle.joined ? (
                <View style={styles.battleJoinButtonContent}>
                  <SymbolView name={APP_ICONS.check} size={14} tintColor={themeColor('#F3F0EB', mode)} />
                  <Text style={[styles.battleJoinButtonText, styles.joinedBattleButtonText]}>
                    {t('Entry submitted')}
                  </Text>
                </View>
              ) : (
                <Text style={styles.battleJoinButtonText}>{t('Join this battle')}</Text>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function EntryVoteStats({
  entry,
  points,
  compact = false,
}: {
  entry: UserBattleEntry;
  points: number;
  compact?: boolean;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const iconColor = themeColor(compact ? '#AAA39A' : '#F5A047', mode);
  const textStyle = compact ? styles.podiumVotes : styles.winnerVotes;
  const iconSize = compact ? 11 : 12;

  return (
    <View style={compact ? styles.podiumVotesWrap : styles.scoreSummaryRow}>
      <View style={styles.scoreStatItem}>
        <SymbolView name={APP_ICONS.like} size={iconSize} tintColor={iconColor} />
        <Text style={textStyle}>{entry.likes}</Text>
      </View>
      <Text style={textStyle}>·</Text>
      <View style={styles.scoreStatItem}>
        <SymbolView name={APP_ICONS.dislike} size={iconSize} tintColor={iconColor} />
        <Text style={textStyle}>{entry.dislikes}</Text>
      </View>
      <Text style={textStyle}>
        · {t('Score')} {entry.score >= 0 ? '+' : ''}
        {entry.score} · {points >= 0 ? '+' : ''}
        {formatPoints(points)}
      </Text>
    </View>
  );
}

function BattleResults({ entries }: { entries: UserBattleEntry[] }) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const winners = getBattleWinners(entries);
  const standings = getBattleStandings(entries);
  const hasVotes = entries.some((entry) => entry.likes + entry.dislikes > 0);
  const lowestScore = Math.min(...entries.map((entry) => entry.score));
  const pointsFor = (entry: UserBattleEntry, place: number) =>
    (hasVotes && place === 1 ? 3 : 0) +
    (entry.likes > 0 ? 1 : 0) -
    (hasVotes && entries.length > 1 && entry.score === lowestScore ? 1 : 0);

  if (entries.length === 0) {
    return (
      <View style={styles.resultsSection}>
        <Text style={styles.resultsEmptyText}>{t('Nobody submitted an entry, so there is no winner.')}</Text>
      </View>
    );
  }

  if (winners.length === 0) {
    return (
      <View style={styles.resultsSection}>
        <Text style={styles.resultsEmptyText}>{t('Nobody voted, so there is no winner.')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.resultsSection} accessibilityLabel={t('Battle results')}>
      <View style={styles.resultsHeadingRow}>
        <SymbolView name={APP_ICONS.trophy} size={15} tintColor={themeColor('#FFAA45', mode)} />
        <Text style={styles.resultsHeading}>
          {winners.length > 1 ? t('Shared win') : t('Winner')}
        </Text>
      </View>
      {winners.map((winner) => (
        <View key={winner.id} style={styles.winnerCard}>
          <BattleMedia source={winner.mediaUrl} mediaType={winner.mediaType} style={styles.winnerMedia} />
          <View style={styles.winnerInfo}>
            <Text numberOfLines={1} style={styles.winnerName}>
              {winner.creator}
              {winner.isMine ? ` (${t('you')})` : ''}
            </Text>
            <EntryVoteStats
              entry={winner}
              points={pointsFor(
                winner,
                standings.find((standing) => standing.entry.id === winner.id)?.place ?? 1
              )}
            />
          </View>
        </View>
      ))}
      {standings.length > winners.length && (
        <View style={styles.podiumList}>
          {standings
            .filter((standing) => standing.place > 1)
            .map(({ entry, place }) => (
              <View key={entry.id} style={styles.podiumRow}>
                <Text style={[styles.podiumPlace, place === 1 && styles.podiumFirstPlace]}>{`${place}.`}</Text>
                <Text numberOfLines={1} style={styles.podiumRowName}>
                  {entry.creator}
                  {entry.isMine ? ` (${t('you')})` : ''}
                </Text>
                <EntryVoteStats entry={entry} points={pointsFor(entry, place)} compact />
              </View>
            ))}
        </View>
      )}
    </View>
  );
}

function PinEntryButton({
  pinned,
  disabled,
  onPress,
  style,
}: {
  pinned: boolean;
  disabled: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pinned ? t('Unpin entry') : t('Pin entry')}
      accessibilityState={{ selected: pinned, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.pinButton, style, disabled && styles.pinButtonDisabled]}>
      <SymbolView
        name={{ ios: pinned ? 'pin.fill' : 'pin', android: 'push_pin', web: 'push_pin' }}
        size={18}
        tintColor={themeColor(pinned ? '#D96B0B' : '#999999', mode, 'tintColor')}
      />
    </Pressable>
  );
}

function PinnedEntryTile({
  entry,
  onUnpin,
}: {
  entry: PinnedBattleEntry;
  onUnpin: (entry: PinnedBattleEntry, pinned: boolean) => Promise<void>;
}) {
  const styles = useThemedStyles(baseStyles);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  const unpin = async () => {
    setPending(true);
    setError(false);
    try {
      await onUnpin(entry, false);
    } catch (caughtError) {
      console.error('Failed to unpin battle entry from profile:', caughtError);
      setError(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={styles.pinnedEntryTile}>
      <View style={styles.pinnedEntryMediaFrame}>
        <BattleMedia
          mediaType={entry.mediaType}
          source={entry.mediaUrl}
          style={styles.pinnedEntryMedia}
        />
        <PinEntryButton
          pinned
          disabled={pending}
          onPress={() => void unpin()}
          style={styles.pinnedEntryPinButton}
        />
      </View>
      <Text numberOfLines={2} style={styles.pinnedEntryTitle}>
        {entry.battleTitle}
      </Text>
      {error && <Text style={styles.pinError}>{t('Couldn’t save pin')}</Text>}
    </View>
  );
}

function PeriodButton({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(baseStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.periodButton, selected && styles.selectedPeriodButton]}>
      <Text style={[styles.periodButtonText, selected && styles.selectedPeriodButtonText]}>
        {title}
      </Text>
    </Pressable>
  );
}

function ChatContent({
  displayName,
  userAvatar,
  refreshKey = 0,
}: {
  displayName: string;
  userAvatar?: string | null;
  refreshKey?: number;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const activeAvatar = userAvatar ?? null;
  const [contactAvatars, setContactAvatars] = useState<Record<string, string | null>>({});
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [userId, setUserId] = useState<string | null>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [chatError, setChatError] = useState('');
  const selectedChatIdRef = useRef<string | null>(null);
  const messageListRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    let active = true;
    contacts.forEach((contact) => {
      getPlayerAvatar(contact.name, contact.id).then((avatar) => {
        if (active && avatar) {
          setContactAvatars((prev) => ({
            ...prev,
            [contact.name]: avatar,
            [contact.id]: avatar,
          }));
        }
      });
    });
    return () => {
      active = false;
    };
  }, [contacts]);

  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);

  const refreshMessagingData = useCallback(async () => {
    if (!userId) {
      return;
    }

    try {
      const nextContacts = await getMessagingSnapshot(userId);
      setContacts(nextContacts);
      const openContactId = selectedChatIdRef.current;
      if (openContactId) {
        const nextMessages = await getDirectMessages(userId, openContactId);
        if (selectedChatIdRef.current === openContactId) {
          setMessages(nextMessages);
        }
      }
      setError('');
    } catch (loadError) {
      console.error('Failed to refresh messages:', loadError);
      setError(t('Could not load messages. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data, error: authError }) => {
      if (!active) {
        return;
      }
      if (authError) {
        throw authError;
      }
      if (!data.user) {
        setError(t('Sign in to view and send messages.'));
        setLoading(false);
        return;
      }
      setUserId(data.user.id);
    }).catch((authError: unknown) => {
      console.error('Failed to get the signed-in user for messages:', authError);
      if (active) {
        setError(t('Could not verify your account. Please sign in again.'));
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      return;
    }

    void Promise.resolve().then(() => refreshMessagingData());
    const channel = subscribeToMessages(() => {
      void refreshMessagingData();
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refreshMessagingData, userId]);

  useEffect(() => {
    if (!userId || !selectedChatId) {
      return;
    }

    let active = true;
    getDirectMessages(userId, selectedChatId)
      .then((nextMessages) => {
        if (active) {
          setMessages(nextMessages);
        }
      })
      .catch((loadError: unknown) => {
        console.error('Failed to load direct messages:', loadError);
        if (active) {
          setChatError(t('Could not load this conversation. Check your connection and try again.'));
        }
      })
      .finally(() => {
        if (active) {
          setLoadingMessages(false);
        }
      });

    markDirectMessagesRead(userId, selectedChatId)
      .then(() => refreshMessagingData())
      .catch((readError: unknown) => {
        console.error('Failed to mark messages as read:', readError);
        if (active) {
          setChatError(t('Messages loaded, but unread status could not be updated.'));
        }
      });

    return () => {
      active = false;
    };
  }, [refreshMessagingData, selectedChatId, userId]);

  const selectedConversation = contacts.find((contact) => contact.id === selectedChatId);
  const report = useReport();

  // After a report or a block (SCRUM-65): reload, and leave a chat with a player who is now blocked.
  const lastRefreshKey = useRef(refreshKey);
  useEffect(() => {
    if (lastRefreshKey.current === refreshKey) {
      return;
    }
    lastRefreshKey.current = refreshKey;
    void refreshMessagingData();
    const openChatId = selectedChatIdRef.current;
    if (openChatId && userId) {
      getDirectMessages(userId, openChatId)
        .then((nextMessages) => {
          if (selectedChatIdRef.current === openChatId) {
            setMessages(nextMessages);
          }
        })
        .catch(() => {});
    }
  }, [refreshKey, refreshMessagingData, userId]);

  useEffect(() => {
    if (selectedChatId && !loading && contacts.length > 0 && !contacts.some((c) => c.id === selectedChatId)) {
      selectedChatIdRef.current = null;
      setSelectedChatId(null);
      setMessages([]);
    }
  }, [contacts, loading, selectedChatId]);

  const sendMessage = async () => {
    const text = draft.trim();
    if (!userId || !selectedChatId || !text || sending) {
      return;
    }

    setSending(true);
    setChatError('');
    try {
      const sentMessage = await sendDirectMessage(userId, selectedChatId, text);
      setMessages((current) =>
        current.some((message) => message.id === sentMessage.id)
          ? current
          : [...current, sentMessage]
      );
      setDraft('');
      await refreshMessagingData();
    } catch (sendError) {
      console.error('Failed to send direct message:', sendError);
      setChatError(t('Message could not be sent. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (selectedChatId) {
    const conversationName = selectedConversation?.name ?? 'Player';
    return (
      <View style={styles.chatScreen}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
          style={styles.chatKeyboard}>
          <View style={styles.chatHeader}>
            <View style={styles.chatHeaderLeft}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Back to messages')}
                onPress={() => {
                  selectedChatIdRef.current = null;
                  setLoadingMessages(false);
                  setSelectedChatId(null);
                  setMessages([]);
                }}
                style={styles.chatBackButton}>
                <Text style={styles.chatBackArrow}>‹</Text>
              </Pressable>
              <UserAvatar
                name={conversationName}
                uri={
                  contactAvatars[conversationName] ??
                  (selectedConversation ? contactAvatars[selectedConversation.id] : undefined) ??
                  (conversationName.toLowerCase() === displayName.toLowerCase() ? activeAvatar : undefined)
                }
                size={40}
              />
              <View style={styles.chatHeaderInfo}>
                <Text style={styles.chatHeaderName}>{conversationName}</Text>
                <Text style={styles.chatOnline}>{t('Direct messages')}</Text>
              </View>
            </View>
            <View style={styles.chatHeaderActions}>
              <ReportButton
                label={t('Report or block {name}', { name: conversationName })}
                onPress={() =>
                  report(
                    {
                      contentType: 'profile',
                      targetUserId: selectedChatId,
                      targetName: conversationName,
                    },
                    ['profile', 'avatar']
                  )
                }
              />
              <UserAvatar name={displayName} uri={activeAvatar} size={36} />
            </View>
          </View>

          <ScrollView
            ref={messageListRef}
            style={styles.messageScroll}
            contentContainerStyle={styles.messageList}
            onContentSizeChange={() => messageListRef.current?.scrollToEnd({ animated: true })}
            showsVerticalScrollIndicator={false}>
            {loadingMessages ? <Text style={styles.chatStatus}>{t('Loading conversation…')}</Text> : null}
            {!loadingMessages && messages.length === 0 ? (
              <Text style={styles.chatStatus}>{t('Send a message to start the conversation.')}</Text>
            ) : null}
            {messages.map((message) => {
              const outgoing = Boolean(userId && message.senderId === userId);
              return (
                <View
                  key={message.id}
                  style={[
                    styles.messageLine,
                    outgoing ? styles.outgoingMessageLine : styles.incomingMessageLine,
                  ]}>
                  {!outgoing ? (
                    <UserAvatar
                      name={conversationName}
                      uri={
                        contactAvatars[conversationName] ??
                        contactAvatars[message.senderId] ??
                        (conversationName.toLowerCase() === displayName.toLowerCase() ? activeAvatar : undefined)
                      }
                      size={28}
                      style={{ marginRight: 8, alignSelf: 'flex-end', marginBottom: 2 }}
                    />
                  ) : null}
                  <Pressable
                    accessibilityHint={outgoing ? undefined : t('Long press to report this message')}
                    delayLongPress={450}
                    disabled={outgoing}
                    onLongPress={() =>
                      report({
                        contentType: 'message',
                        contentId: message.id,
                        targetUserId: message.senderId,
                        targetName: conversationName,
                      })
                    }
                    style={[
                      styles.messageBubble,
                      outgoing ? styles.outgoingMessageBubble : styles.incomingMessageBubble,
                    ]}>
                    <Text
                      style={[
                        styles.messageText,
                        outgoing && styles.outgoingMessageText,
                      ]}>
                      {message.body}
                    </Text>
                    <Text
                      style={[
                        styles.messageTime,
                        outgoing && styles.outgoingMessageTime,
                      ]}>
                      {formatChatTime(message.createdAt)}
                    </Text>
                  </Pressable>
                  {outgoing ? (
                    <UserAvatar
                      name={displayName}
                      uri={activeAvatar}
                      size={28}
                      style={{ marginLeft: 8, alignSelf: 'flex-end', marginBottom: 2 }}
                    />
                  ) : null}
                </View>
              );
            })}
          </ScrollView>

          {chatError ? <Text style={styles.chatError}>{chatError}</Text> : null}
          <View style={styles.composer}>
            <TextInput
              accessibilityLabel={t('Write a message')}
              maxLength={4000}
              placeholder={t('Write a message...')}
              placeholderTextColor={themeColor('#999999', mode)}
              returnKeyType="send"
              onChangeText={setDraft}
              onSubmitEditing={() => void sendMessage()}
              value={draft}
              style={styles.composerInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Send message')}
              disabled={!draft.trim() || sending}
              onPress={() => void sendMessage()}
              style={[
                styles.sendButton,
                (!draft.trim() || sending) && styles.disabledSendButton,
              ]}>
              <Text
                style={[
                  styles.sendButtonText,
                  (!draft.trim() || sending) && styles.disabledSendButtonText,
                ]}>
                {sending ? '…' : '↑'}
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    );
  }

  const visibleConversations = contacts.filter((contact) => {
    const searchTerm = search.trim().toLowerCase();
    const matchesSearch =
      contact.name.toLowerCase().includes(searchTerm) ||
      contact.lastMessage.toLowerCase().includes(searchTerm);
    const matchesFilter = filter === 'all' || contact.unreadCount > 0;
    return matchesSearch && matchesFilter;
  });

  return (
    <ScrollView
      style={styles.contentScroll}
      contentContainerStyle={styles.chatListContent}
      showsVerticalScrollIndicator={false}>
      <View style={styles.pageHeading}>
        <View style={styles.chatHeaderTopRow}>
          <Text style={styles.pageTitle}>{t('Messages')}</Text>
          <UserAvatar name={displayName} uri={activeAvatar} size={38} />
        </View>
        <Text style={styles.pageSubtitle}>{t('Keep the conversation going')}</Text>
      </View>

      <View style={styles.chatSearch}>
        <SymbolView
          accessibilityLabel={t('Search messages')}
          name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
          size={19}
          tintColor={themeColor('#F28C28', mode, 'tintColor')}
          style={styles.chatSearchIcon}
        />
        <TextInput
          accessibilityLabel={t('Search conversations')}
          placeholder={t('Search messages')}
          placeholderTextColor={themeColor('#999999', mode)}
          onChangeText={setSearch}
          style={styles.chatSearchInput}
          value={search}
        />
      </View>

      <View style={styles.chatFilters}>
        <PeriodButton
          title={t('All')}
          selected={filter === 'all'}
          onPress={() => setFilter('all')}
        />
        <PeriodButton
          title={t('Unread')}
          selected={filter === 'unread'}
          onPress={() => setFilter('unread')}
        />
      </View>

      <View style={styles.conversationList}>
        {loading ? (
          <Text style={styles.chatStatus}>{t('Loading players and conversations…')}</Text>
        ) : error ? (
          <View style={styles.chatEmptyState}>
            <Text style={styles.chatError}>{error}</Text>
            {userId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void refreshMessagingData()}
                style={styles.retryButton}>
                <Text style={styles.retryButtonText}>{t('Try again')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : visibleConversations.length === 0 ? (
          <Text style={styles.chatStatus}>
            {contacts.length === 0
              ? t('No other players have joined yet.')
              : filter === 'unread' && !search.trim()
                ? t('You have no unread messages.')
                : t('No players match your search.')}
          </Text>
        ) : (
          visibleConversations.map((conversation) => (
            <Pressable
              key={conversation.id}
              accessibilityRole="button"
              accessibilityLabel={t('Open chat with {name}', { name: conversation.name })}
              onPress={() => {
                setChatError('');
                setDraft('');
                setMessages([]);
                setLoadingMessages(true);
                selectedChatIdRef.current = conversation.id;
                setSelectedChatId(conversation.id);
              }}
              style={styles.conversationRow}>
              <UserAvatar
                name={conversation.name}
                uri={
                  contactAvatars[conversation.name] ??
                  contactAvatars[conversation.id] ??
                  (conversation.name.toLowerCase() === displayName.toLowerCase() ? activeAvatar : undefined)
                }
                size={50}
              />
              <View style={styles.conversationInfo}>
                <View style={styles.conversationTopline}>
                  <Text style={styles.conversationName}>{conversation.name}</Text>
                  <Text style={styles.conversationTime}>
                    {conversation.lastMessageAt ? formatInboxTime(conversation.lastMessageAt) : ''}
                  </Text>
                </View>
                <View style={styles.conversationBottomline}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.conversationPreview,
                      conversation.unreadCount > 0 && styles.unreadPreview,
                    ]}>
                    {conversation.lastMessage || t('Start a conversation')}
                  </Text>
                  {conversation.unreadCount > 0 ? (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>
                        {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function colorForName(name: string, mode: 'light' | 'dark') {
  const colors = ['#F28C28', '#A8A8A8', '#F5B565', '#888888', '#888888'];
  const colorIndex = name.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return themeColor(colors[colorIndex % colors.length], mode, 'backgroundColor');
}

function formatChatTime(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString(getLocale(), { hour: 'numeric', minute: '2-digit' });
}

function formatInboxTime(timestamp: string) {
  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return formatChatTime(timestamp);
  }
  if (now.getTime() - date.getTime() < 7 * 24 * 60 * 60 * 1000) {
    return date.toLocaleDateString(getLocale(), { weekday: 'short' });
  }
  return date.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

function LineIcon({ type, active }: { type: Exclude<FeedTabId, 'create'>; active: boolean }) {
  const { mode } = useAppTheme();
  const activeStroke = themeColor('#F28C28', mode);
  const activeFill = themeColor('#FFE6C7', mode, 'fill');
  const inactiveStroke = themeColor('#9F9F9F', mode);
  const bgColor = themeColor('#171717', mode, 'fill');
  const strokeWidth = 3;

  if (type === 'challenges') {
    if (active) {
      return (
        <Svg width={36} height={36} viewBox="129 38 38 38">
          <Path
            d="M138.5 39.3569V54.2855C138.5 56.8051 139.501 59.2214 141.282 61.003C143.064 62.7846 145.48 63.7855 148 63.7855C150.52 63.7855 152.936 62.7846 154.718 61.003C156.499 59.2214 157.5 56.8051 157.5 54.2855V39.3569H138.5Z"
            fill={activeFill}
          />
          <Path
            d="M148 63.7855V74.6426M148 74.6426H138.5M148 74.6426H157.5M138.5 39.3569H130.357V47.4998C130.357 49.6594 131.215 51.7306 132.742 53.2577C134.269 54.7847 136.341 55.6426 138.5 55.6426V39.3569ZM157.5 39.3569H165.643V47.4998C165.643 49.6594 164.785 51.7306 163.258 53.2577C161.731 54.7847 159.66 55.6426 157.5 55.6426V39.3569Z"
            fill="none"
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
          <Path
            d="M138.5 39.3569V54.2855C138.5 56.8051 139.501 59.2214 141.282 61.003C143.064 62.7846 145.48 63.7855 148 63.7855C150.52 63.7855 152.936 62.7846 154.718 61.003C156.499 59.2214 157.5 56.8051 157.5 54.2855V39.3569H138.5Z"
            fill="none"
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
        </Svg>
      );
    }
    return (
      <Svg width={36} height={36} viewBox="38.5 37.5 38 38">
        <Path
          d="M57.5004 61.6785V69.9642M57.5004 69.9642H50.2504M57.5004 69.9642H64.7504M50.2504 43.0356H44.0361V49.2499C44.0361 50.8981 44.6909 52.4787 45.8563 53.6441C47.0217 54.8095 48.6023 55.4642 50.2504 55.4642V43.0356ZM64.7504 43.0356H70.9647V49.2499C70.9647 50.8981 70.31 52.4787 69.1446 53.6441C67.9792 54.8095 66.3985 55.4642 64.7504 55.4642V43.0356Z"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Path
          d="M50.25 43.0356V54.4285C50.25 56.3513 51.0138 58.1954 52.3735 59.555C53.7331 60.9147 55.5772 61.6785 57.5 61.6785C59.4228 61.6785 61.2669 60.9147 62.6265 59.555C63.9862 58.1954 64.75 56.3513 64.75 54.4285V43.0356H50.25Z"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
      </Svg>
    );
  }

  if (type === 'home') {
    if (active) {
      return (
        <Svg width={36} height={36} viewBox="133.5 36.5 38 38">
          <Path
            d="M135.553 55.4813V60.2151C135.553 66.4388 135.553 69.5506 137.486 71.4837C139.419 73.4168 142.531 73.4168 148.754 73.4168H156.298C162.522 73.4168 165.634 73.4168 167.567 71.4837C169.5 69.5506 169.5 66.4388 169.5 60.2151V55.4813C169.5 52.3091 169.5 50.7249 168.829 49.3519C168.157 47.9789 166.905 47.0058 164.404 45.0595L160.632 42.1268C156.738 39.0979 154.79 37.5835 152.526 37.5835C150.263 37.5835 148.315 39.0979 144.421 42.1268L140.649 45.0595C138.146 47.0058 136.896 47.9789 136.224 49.3519C135.553 50.7249 135.553 52.3091 135.553 55.4813Z"
            fill={activeFill}
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={strokeWidth}
          />
          <Path
            d="M147.138 64.3911V71.6656H157.915V64.3911L154.682 61.9663H150.371L147.138 64.3911Z"
            fill={bgColor}
          />
          <Path
            d="M147.812 72.0697V65.4688C147.812 64.0638 147.812 63.3603 148.028 62.8021C148.189 62.3864 148.435 62.0089 148.75 61.6936C149.065 61.3783 149.442 61.1321 149.858 60.9708C150.418 60.7539 151.121 60.7539 152.526 60.7539C153.931 60.7539 154.635 60.7539 155.193 60.9708C155.609 61.1317 155.986 61.3775 156.302 61.6925C156.617 62.0074 156.863 62.3847 157.024 62.8002C157.241 63.3603 157.241 64.0638 157.241 65.4688V72.0697"
            fill="none"
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={strokeWidth}
          />
        </Svg>
      );
    }
    return (
      <Svg width={36} height={36} viewBox="38.5 36.5 38 38">
        <Path
          d="M43.0527 55.4839V59.5204C43.0527 64.8274 43.0527 67.4809 44.7011 69.1293C46.3495 70.7777 49.003 70.7777 54.31 70.7777H60.7428C66.0498 70.7777 68.7033 70.7777 70.3517 69.1293C72.0001 67.4809 72.0001 64.8274 72.0001 59.5204V55.4839C72.0001 52.7789 72.0001 51.428 71.4276 50.2573C70.8551 49.0865 69.7872 48.2567 67.6548 46.597L64.4384 44.0963C61.1175 41.5135 59.4562 40.2222 57.5264 40.2222C55.5966 40.2222 53.9353 41.5135 50.6144 44.0963L47.3981 46.597C45.264 48.2567 44.1978 49.0865 43.6252 50.2573C43.0527 51.428 43.0527 52.7789 43.0527 55.4839Z"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Path
          d="M53.5059 69.6291V64.0004C53.5059 62.8023 53.5059 62.2025 53.6908 61.7265C53.828 61.3721 54.0376 61.0501 54.3062 60.7813C54.5748 60.5124 54.8965 60.3025 55.2507 60.1649C55.7284 59.98 56.3282 59.98 57.5263 59.98C58.7244 59.98 59.3243 59.98 59.8003 60.1649C60.1547 60.3021 60.4766 60.5117 60.7455 60.7803C61.0144 61.0489 61.2243 61.3706 61.3619 61.7249C61.5468 62.2025 61.5468 62.8023 61.5468 64.0004V69.6291"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
      </Svg>
    );
  }

  if (type === 'messages') {
    if (active) {
      return (
        <Svg width={36} height={36} viewBox="125 38 38 38">
          <Path
            d="M143.995 39.52C140.833 39.5213 137.731 40.38 135.019 42.0046C132.307 43.6293 130.086 45.9591 128.593 48.746C127.1 51.5329 126.391 54.6725 126.541 57.8305C126.692 60.9884 127.695 64.0466 129.446 66.6792L126.515 74.48L136.332 72.7076C138.696 73.8617 141.289 74.4675 143.92 74.4798C146.55 74.4922 149.149 73.9108 151.524 72.7789C153.898 71.647 155.986 69.9939 157.633 67.9428C159.28 65.8916 160.442 63.4953 161.034 60.9324C161.625 58.3695 161.631 55.7061 161.05 53.1407C160.47 50.5752 159.317 48.174 157.68 46.1158C156.042 44.0576 153.961 42.3955 151.591 41.2535C149.222 40.1115 146.625 39.5189 143.995 39.52Z"
            fill={activeFill}
          />
          <Path
            d="M143.995 39.52C140.833 39.5213 137.731 40.38 135.019 42.0046C132.307 43.6293 130.086 45.9591 128.593 48.746C127.1 51.5329 126.391 54.6725 126.541 57.8305C126.692 60.9884 127.695 64.0466 129.446 66.6792L126.515 74.48L136.332 72.7076C139.029 74.0252 142.02 74.6261 145.017 74.4524C148.014 74.2786 150.915 73.3361 153.442 71.7156C155.969 70.0951 158.035 67.8513 159.443 65.2002C160.851 62.5491 161.553 59.5802 161.48 56.5793"
            fill="none"
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
          <Path
            d="M154.857 52.9284C156.657 52.9284 158.383 52.2134 159.655 50.9409C160.928 49.6683 161.643 47.9423 161.643 46.1426C161.643 44.343 160.928 42.617 159.655 41.3444C158.383 40.0719 156.657 39.3569 154.857 39.3569C153.057 39.3569 151.331 40.0719 150.059 41.3444C148.786 42.617 148.071 44.343 148.071 46.1426C148.071 47.9423 148.786 49.6683 150.059 50.9409C151.331 52.2134 153.057 52.9284 154.857 52.9284Z"
            fill={bgColor}
            stroke={activeStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
        </Svg>
      );
    }
    return (
      <Svg width={36} height={36} viewBox="36.5 38.5 38 38">
        <Path
          d="M55.3749 44.1245C52.9558 44.1255 50.5823 44.7825 48.5071 46.0256C46.4319 47.2688 44.7326 49.0514 43.5904 51.1838C42.4481 53.3162 41.9055 55.7185 42.0205 58.1348C42.1354 60.5512 42.9035 62.8911 44.243 64.9054L42 70.8743L49.512 69.5181C51.5756 70.5263 53.8642 70.9861 56.1571 70.8531C58.45 70.7202 60.6701 69.999 62.6034 68.7591C64.5368 67.5192 66.1182 65.8023 67.1955 63.7738C68.2727 61.7453 68.8094 59.4736 68.7539 57.1775"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Path
          d="M63.6863 54.3842C65.0633 54.3842 66.3839 53.8372 67.3576 52.8635C68.3314 51.8898 68.8784 50.5692 68.8784 49.1921C68.8784 47.8151 68.3314 46.4944 67.3576 45.5207C66.3839 44.547 65.0633 44 63.6863 44C62.3092 44 60.9886 44.547 60.0149 45.5207C59.0412 46.4944 58.4941 47.8151 58.4941 49.1921C58.4941 50.5692 59.0412 51.8898 60.0149 52.8635C60.9886 53.8372 62.3092 54.3842 63.6863 54.3842Z"
          fill="none"
          stroke={inactiveStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
      </Svg>
    );
  }

  if (active) {
    return (
      <Svg width={36} height={36} viewBox="152 38 38 38">
        <Path
          d="M159.527 70.3174C160.733 68.3362 162.429 66.6987 164.451 65.5625C166.473 64.4262 168.753 63.8294 171.073 63.8295C175.963 63.8295 180.248 66.4247 182.618 70.3174C185.315 67.9663 187.23 64.8481 188.107 61.3796C188.984 57.911 188.781 54.2575 187.526 50.9073C186.27 47.5571 184.022 44.6699 181.082 42.6317C178.141 40.5936 174.649 39.5015 171.071 39.5015C167.494 39.5015 164.001 40.5936 161.061 42.6317C158.121 44.6699 155.873 47.5571 154.617 50.9073C153.362 54.2575 153.159 57.911 154.036 61.3796C154.913 64.8481 156.828 67.9663 159.524 70.3174M171.073 59.7746C172.865 59.7746 174.584 59.0625 175.852 57.7951C177.119 56.5277 177.831 54.8087 177.831 53.0163C177.831 51.224 177.119 49.505 175.852 48.2376C174.584 46.9701 172.865 46.2581 171.073 46.2581C169.28 46.2581 167.561 46.9701 166.294 48.2376C165.027 49.505 164.315 51.224 164.315 53.0163C164.315 54.8087 165.027 56.5277 166.294 57.7951C167.561 59.0625 169.28 59.7746 171.073 59.7746Z"
          fill={activeFill}
          clipRule="evenodd"
          fillRule="evenodd"
        />
        <Path
          d="M159.529 70.3176C160.736 68.3375 162.431 66.701 164.453 65.5654C166.474 64.4298 168.754 63.8334 171.072 63.8334C173.391 63.8334 175.671 64.4298 177.692 65.5654C179.714 66.701 181.409 68.3375 182.615 70.3176M171.072 59.7748C172.865 59.7748 174.584 59.0627 175.851 57.7953C177.119 56.5279 177.831 54.8089 177.831 53.0165C177.831 51.2241 177.119 49.5052 175.851 48.2377C174.584 46.9703 172.865 46.2583 171.072 46.2583C169.28 46.2583 167.561 46.9703 166.294 48.2377C165.026 49.5052 164.314 51.2241 164.314 53.0165C164.314 54.8089 165.026 56.5279 166.294 57.7953C167.561 59.0627 169.28 59.7748 171.072 59.7748Z"
          fill="none"
          stroke={activeStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
        <Path
          d="M171.072 74.6428C175.733 74.6428 180.202 72.7915 183.497 69.4962C186.792 66.201 188.644 61.7316 188.644 57.0714C188.644 52.4112 186.792 47.9418 183.497 44.6465C180.202 41.3513 175.733 39.5 171.072 39.5C166.412 39.5 161.943 41.3513 158.648 44.6465C155.352 47.9418 153.501 52.4112 153.501 57.0714C153.501 61.7316 155.352 66.201 158.648 69.4962C161.943 72.7915 166.412 74.6428 171.072 74.6428Z"
          fill="none"
          stroke={activeStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={3}
        />
      </Svg>
    );
  }

  return (
    <Svg width={36} height={36} viewBox="38 45 38 38">
      <Path
        d="M47.9229 74.5708C48.879 73.0013 50.2229 71.7041 51.8252 70.804C53.4275 69.9039 55.2345 69.4311 57.0723 69.4311C58.9101 69.4311 60.7171 69.9039 62.3194 70.804C63.9217 71.7041 65.2656 73.0013 66.2218 74.5708M57.0723 66.2141C58.493 66.2141 59.8555 65.6498 60.8601 64.6452C61.8647 63.6406 62.4291 62.278 62.4291 60.8573C62.4291 59.4366 61.8647 58.0741 60.8601 57.0695C59.8555 56.0649 58.493 55.5005 57.0723 55.5005C55.6516 55.5005 54.2891 56.0649 53.2845 57.0695C52.2799 58.0741 51.7155 59.4366 51.7155 60.8573C51.7155 62.278 52.2799 63.6406 53.2845 64.6452C54.2891 65.6498 55.6516 66.2141 57.0723 66.2141Z"
        fill="none"
        stroke={inactiveStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3}
      />
      <Path
        d="M57.0723 77.999C60.7661 77.999 64.3087 76.5316 66.9207 73.9197C69.5326 71.3077 71 67.7652 71 64.0713C71 60.3774 69.5326 56.8349 66.9207 54.2229C64.3087 51.6109 60.7661 50.1436 57.0723 50.1436C53.3784 50.1436 49.8358 51.6109 47.2239 54.2229C44.6119 56.8349 43.1445 60.3774 43.1445 64.0713C43.1445 67.7652 44.6119 71.3077 47.2239 73.9197C49.8358 76.5316 53.3784 77.999 57.0723 77.999Z"
        fill="none"
        stroke={inactiveStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={3}
      />
    </Svg>
  );
}

function SettingsIcon({ color, size = 24 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30" fill="none">
      <Path
        d="M3.75 6.25H8.75M26.25 6.25H13.75M3.75 15H18.75M26.25 15H23.75M3.75 23.75H6.25M26.25 23.75H11.25"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M13.75 6.25C13.75 7.63071 12.6307 8.75 11.25 8.75C9.86929 8.75 8.75 7.63071 8.75 6.25C8.75 4.86929 9.86929 3.75 11.25 3.75C12.6307 3.75 13.75 4.86929 13.75 6.25Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M23.75 15C23.75 16.3807 22.6307 17.5 21.25 17.5C19.8693 17.5 18.75 16.3807 18.75 15C18.75 13.6193 19.8693 12.5 21.25 12.5C22.6307 12.5 23.75 13.6193 23.75 15Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M11.25 23.75C11.25 25.1307 10.1307 26.25 8.75 26.25C7.36929 26.25 6.25 25.1307 6.25 23.75C6.25 22.3693 7.36929 21.25 8.75 21.25C10.1307 21.25 11.25 22.3693 11.25 23.75Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function ProfileContent({
  displayName,
  currentUserId,
  tags,
  userAvatar,
  pinnedEntries,
  onTogglePinnedEntry,
  onPickAvatar,
  onRemoveAvatar,
  onOpenSettings,
}: {
  displayName: string;
  currentUserId: string | null;
  tags: string;
  userAvatar?: string | null;
  pinnedEntries: PinnedBattleEntry[];
  onTogglePinnedEntry: (entry: PinnedBattleEntry, pinned: boolean) => Promise<void>;
  onPickAvatar: () => void;
  onRemoveAvatar: () => void;
  onOpenSettings: () => void;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const [showPointsHint, setShowPointsHint] = useState(false);
  const [profileStats, setProfileStats] = useState<{
    userId: string;
    stats?: PlayerBattleStats;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!currentUserId) {
      return;
    }

    let active = true;
    getPlayerBattleStats(currentUserId)
      .then((stats) => {
        if (active) {
          setProfileStats({ userId: currentUserId, stats });
        }
      })
      .catch(() => {
        if (active) {
          setProfileStats({
            userId: currentUserId,
            error: t('Could not load your battle stats.'),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  const stats =
    profileStats?.userId === currentUserId ? profileStats.stats : undefined;
  const profileStatsError =
    profileStats?.userId === currentUserId ? profileStats.error : undefined;
  const achievements: {
    icon: ComponentProps<typeof SymbolView>['name'];
    label: string;
    unlocked: boolean;
  }[] = [
    {
      icon: { ios: 'photo.fill', android: 'photo', web: 'photo' },
      label: t('First entry'),
      unlocked: (stats?.entriesPlayed ?? 0) >= 1,
    },
    {
      icon: { ios: 'hand.thumbsup.fill', android: 'thumb_up', web: 'thumb_up' },
      label: t('First vote'),
      unlocked: (stats?.votesCast ?? 0) >= 1,
    },
    {
      icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
      label: t('First like'),
      unlocked: (stats?.likesReceived ?? 0) >= 1,
    },
    {
      icon: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
      label: t('First win'),
      unlocked: (stats?.wins ?? 0) >= 1,
    },
    {
      icon: { ios: 'person.3.fill', android: 'groups', web: 'groups' },
      label: t('5 entries'),
      unlocked: (stats?.entriesPlayed ?? 0) >= 5,
    },
    {
      icon: { ios: 'hand.thumbsup.fill', android: 'thumb_up', web: 'thumb_up' },
      label: t('10 votes'),
      unlocked: (stats?.votesCast ?? 0) >= 10,
    },
    {
      icon: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
      label: t('10 likes'),
      unlocked: (stats?.likesReceived ?? 0) >= 10,
    },
    {
      icon: { ios: 'medal.fill', android: 'military_tech', web: 'military_tech' },
      label: t('3 wins'),
      unlocked: (stats?.wins ?? 0) >= 3,
    },
    {
      icon: { ios: 'star.fill', android: 'star', web: 'star' },
      label: t('25 points'),
      unlocked: (stats?.points ?? 0) >= 25,
    },
    {
      icon: { ios: 'crown.fill', android: 'workspace_premium', web: 'workspace_premium' },
      label: t('100 points'),
      unlocked: (stats?.points ?? 0) >= 100,
    },
  ];
  const unlockedAchievements = achievements.filter((achievement) => achievement.unlocked).length;
  const points = stats?.points ?? 0;
  const pointsScale = getBattlePointsScale(points);
  const helpIconColor = showPointsHint
    ? mode === 'light'
      ? '#FFFFFF'
      : '#171717'
    : themeColor('#F5A047', mode);

  const handleAvatarPress = () => {
    if (userAvatar) {
      setShowAvatarMenu(true);
    } else {
      onPickAvatar();
    }
  };

  return (
    <>
      <ScrollView
        style={styles.profileScroll}
        contentContainerStyle={styles.profileContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.profileHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Change profile avatar')}
            onPress={handleAvatarPress}
            style={styles.avatarPressable}>
            <View style={styles.avatarRing}>
              <UserAvatar name={displayName} uri={userAvatar} size={96} />
            </View>
            <View style={styles.avatarEditBadge}>
              <SymbolView
                accessibilityLabel={t('Change photo')}
                name={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }}
                size={15}
                tintColor={mode === 'light' ? '#FFFFFF' : '#171717'}
              />
            </View>
          </Pressable>
        <Text style={styles.profileName} numberOfLines={1}>
          {displayName}
        </Text>
        {tags ? <Text style={styles.profileTags}>{tags}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Open settings')}
          hitSlop={6}
          onPress={onOpenSettings}
          style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsButtonPressed]}>
          <SettingsIcon color={themeColor('#F28C28', mode)} size={24} />
        </Pressable>
      </View>

      <View style={styles.levelCard}>
        <View style={styles.levelHeader}>
          <View style={styles.levelTitleRow}>
            <Text style={styles.levelTitle}>{t('Battle points')}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('How battle points work')}
              accessibilityState={{ expanded: showPointsHint }}
              hitSlop={8}
              onPress={() => setShowPointsHint((current) => !current)}
              style={({ pressed }) => [
                styles.levelHelpButton,
                showPointsHint && styles.levelHelpButtonActive,
                pressed && { opacity: 0.75 },
              ]}>
              <Svg width={13} height={13} viewBox="0 0 24 24">
                <Path
                  d="M9.2 9.1C9.2 7.35 10.45 6.1 12 6.1C13.55 6.1 14.8 7.3 14.8 8.75C14.8 10 13.9 10.75 13 11.4C12.25 11.95 12 12.5 12 13.55V14.2"
                  fill="none"
                  stroke={helpIconColor}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Circle cx="12" cy="18" r="1.4" fill={helpIconColor} />
              </Svg>
            </Pressable>
          </View>
          <Text style={styles.profilePoints}>{formatPoints(points)}</Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t('Battle points')}
          accessibilityValue={{
            min: pointsScale.min,
            max: pointsScale.max,
            now: Math.max(pointsScale.min, Math.min(pointsScale.max, points)),
          }}
          style={styles.progressTrack}>
          {pointsScale.progressPercent > 0 ? (
            <View
              style={[
                styles.progressFill,
                { width: `${pointsScale.progressPercent}%` },
              ]}
            />
          ) : null}
        </View>
        <View style={styles.levelScaleRow}>
          <Text style={styles.levelScaleLabel}>{pointsScale.min}</Text>
          <Text style={styles.levelScaleGoal}>
            {t('Goal: {target}', { target: formatPoints(pointsScale.max) })}
          </Text>
        </View>
        {showPointsHint ? (
          <View style={styles.pointsHintBox}>
            <Text style={styles.levelDescription}>
              {t('+3 for a win · +1 when an entry gets a like · −1 for last place')}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.statsRow}>
        <ProfileStat value={String(stats?.entriesPlayed ?? 0)} label={t('Entries')} />
        <ProfileStat value={String(stats?.votesCast ?? 0)} label={t('Votes cast')} />
        <ProfileStat value={String(stats?.wins ?? 0)} label={t('Wins')} />
      </View>

      <View style={styles.profileSectionHeader}>
        <Text style={styles.profileSectionTitle}>{t('Achievements')}</Text>
        <Text style={styles.achievementCount}>
          {t('{unlocked} of {total} unlocked', { unlocked: unlockedAchievements, total: achievements.length })}
        </Text>
      </View>
      {profileStatsError ? (
        <Text style={styles.leaderboardMessage}>{profileStatsError}</Text>
      ) : null}
      {currentUserId && !stats && !profileStatsError ? (
        <Text style={styles.leaderboardMessage}>{t('Loading your battle stats…')}</Text>
      ) : null}
      <View style={styles.achievementsCard}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.achievementsContent}>
          {achievements.map((achievement) => (
            <AchievementBadge
              key={achievement.label}
              icon={achievement.icon}
              label={achievement.label}
              unlocked={achievement.unlocked}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.pinnedPhotosHeader}>
        <Text style={styles.profileSectionTitle}>{t('Pinned photos')}</Text>
        <SymbolView
          accessibilityLabel={t('Pinned photos')}
          name={{ ios: 'pin.fill', android: 'push_pin', web: 'push_pin' }}
          size={18}
          tintColor={themeColor('#F28C28', mode, 'tintColor')}
          style={styles.pinnedIcon}
        />
      </View>
      {pinnedEntries.length === 0 ? (
        <View style={styles.pinnedPhotosCard}>
          <View style={styles.pinnedPhotosIconWrap}>
            <SymbolView
              accessibilityLabel={t('Photo collection')}
              name={{ ios: 'photo.on.rectangle.angled', android: 'photo_library', web: 'photo_library' }}
              size={28}
              tintColor={themeColor('#F28C28', mode, 'tintColor')}
              style={styles.pinnedPhotosIcon}
            />
          </View>
          <Text style={styles.pinnedPhotosTitle}>{t('Your best moments, on display')}</Text>
          <Text style={styles.pinnedPhotosDescription}>
            {t('Pin your favorite entry photos and videos here.')}
          </Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pinnedEntriesList}>
          {pinnedEntries.map((entry) => (
            <PinnedEntryTile
              key={entry.id}
              entry={entry}
              onUnpin={onTogglePinnedEntry}
            />
          ))}
        </ScrollView>
      )}
    </ScrollView>

    <Modal
      animationType="fade"
      transparent
      visible={showAvatarMenu}
      onRequestClose={() => setShowAvatarMenu(false)}>
      <Pressable
        style={styles.participationOverlay}
        onPress={() => setShowAvatarMenu(false)}>
        <Pressable style={styles.participationSheet} onPress={(e) => e.stopPropagation()}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Close photo menu')}
            onPress={() => setShowAvatarMenu(false)}
            style={({ pressed }) => [styles.closeParticipationButton, pressed && { opacity: 0.75 }]}>
            <Text style={styles.closeParticipationText}>×</Text>
          </Pressable>
          <Text style={styles.participationTitle}>{t('Profile photo')}</Text>
          <Text style={styles.participationSubtitle}>{displayName}</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Choose new photo from gallery')}
            onPress={() => {
              setShowAvatarMenu(false);
              onPickAvatar();
            }}
            style={({ pressed }) => [styles.participationAction, pressed && { opacity: 0.75 }]}>
            <SymbolView
              name={{ ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' }}
              size={22}
              tintColor={mode === 'light' ? '#208AEF' : '#F28C28'}
            />
            <Text style={styles.participationActionText}>{t('Choose from gallery')}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Remove photo')}
            onPress={() => {
              setShowAvatarMenu(false);
              onRemoveAvatar();
            }}
            style={({ pressed }) => [styles.participationAction, pressed && { opacity: 0.75 }]}>
            <SymbolView
              name={{ ios: 'trash.fill', android: 'delete', web: 'delete' }}
              size={22}
              tintColor="#E53935"
            />
            <Text style={[styles.participationActionText, { color: '#E53935' }]}>{t('Remove photo')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  </>
  );
}

function AchievementBadge({
  icon,
  label,
  unlocked = false,
}: {
  icon: ComponentProps<typeof SymbolView>['name'];
  label: string;
  unlocked?: boolean;
}) {
  const styles = useThemedStyles(baseStyles);
  const { mode } = useAppTheme();
  return (
    <View
      accessibilityLabel={`${label}, ${unlocked ? t('unlocked') : t('locked')}`}
      style={styles.achievementBadge}>
      <View
        style={[
          styles.achievementIconWrap,
          unlocked ? styles.unlockedAchievement : styles.lockedAchievement,
        ]}>
        <SymbolView
          name={icon}
          size={23}
          tintColor={themeColor(unlocked ? '#171717' : '#A8A8A8', mode, 'tintColor')}
          style={styles.achievementIcon}
        />
      </View>
      <Text
        style={[
          styles.achievementLabel,
          !unlocked && styles.lockedAchievementLabel,
        ]}>
        {label}
      </Text>
    </View>
  );
}

function ProfileStat({ value, label }: { value: string; label: string }) {
  const styles = useThemedStyles(baseStyles);
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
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
  profileScroll: {
    flex: 1,
  },
  profileContent: {
    paddingTop: 44,
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  profileHeader: {
    alignItems: 'center',
    paddingTop: 10,
  },
  avatarPressable: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 56,
    borderWidth: 5,
    borderColor: '#F28C28',
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F28C28',
    borderWidth: 2,
    borderColor: '#171717',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 48,
    backgroundColor: '#A8A8A8',
  },
  avatarSymbol: {
    width: 90,
    height: 90,
  },
  profileName: {
    maxWidth: '90%',
    marginTop: 8,
    color: '#F3F0EB',
    fontSize: 23,
  },
  profileTags: {
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 17,
  },
  settingsButton: {
    position: 'absolute',
    top: -1,
    right: 0,
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 23,
    backgroundColor: '#242424',
    shadowColor: '#706050',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  settingsButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  settingsIcon: {
    width: 24,
    height: 24,
  },
  levelCard: {
    marginTop: 24,
    padding: 18,
    borderRadius: 34,
    backgroundColor: '#222222',
    shadowColor: '#706050',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 5,
    elevation: 3,
  },
  pinButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: '#171717',
    borderWidth: 1,
    borderColor: '#49321F',
  },
  pinButtonDisabled: {
    opacity: 0.55,
  },
  pinError: {
    marginTop: 4,
    color: '#FF9B86',
    fontSize: 11,
  },
  emptyMineCard: {
    alignItems: 'center',
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 36,
    borderRadius: 22,
    backgroundColor: '#202020',
  },
  emptyMineTitle: {
    color: '#F3F0EB',
    fontSize: 17,
    fontWeight: '700',
  },
  emptyMineText: {
    marginTop: 6,
    color: '#AAA39A',
    fontSize: 13,
    textAlign: 'center',
  },
  battleTagRow: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  battleStageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  battleStageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#332416',
  },
  battleStageBadgeActive: {
    backgroundColor: '#3A2919',
  },
  battleStageBadgeEnded: {
    backgroundColor: '#2B2B2B',
  },
  battleStageDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#5CC27A',
  },
  battleStageDotActive: {
    backgroundColor: '#F28C28',
  },
  battleStageDotEnded: {
    backgroundColor: '#888888',
  },
  battleStageText: {
    color: '#5CC27A',
    fontSize: 12,
    fontWeight: '600',
  },
  battleStageTextActive: {
    color: '#F28C28',
  },
  battleStageTextEnded: {
    color: '#AAA39A',
  },
  createdByText: {
    marginTop: 8,
    color: '#F5A047',
    fontSize: 12,
    fontWeight: '600',
  },
  levelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  levelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelTitle: {
    color: '#F28C28',
    fontSize: 19,
    fontWeight: '600',
  },
  levelHelpButton: {
    width: 24,
    height: 24,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#49321F',
    backgroundColor: '#222222',
  },
  levelHelpButtonActive: {
    borderColor: '#F28C28',
    backgroundColor: '#F28C28',
  },
  profilePoints: {
    color: '#F3F0EB',
    fontSize: 18,
    fontWeight: '700',
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  streakIcon: {
    width: 24,
    height: 24,
  },
  streakText: {
    color: '#F28C28',
    fontSize: 14,
  },
  progressTrack: {
    height: 18,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#F28C28',
    borderRadius: 12,
    backgroundColor: '#222222',
  },
  progressFill: {
    height: '100%',
    borderRadius: 10,
    backgroundColor: '#F28C28',
  },
  levelScaleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  levelScaleLabel: {
    color: '#AAA39A',
    fontSize: 12,
    fontWeight: '600',
  },
  levelScaleGoal: {
    color: '#F5A047',
    fontSize: 12,
    fontWeight: '600',
  },
  pointsHintBox: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 16,
    backgroundColor: '#222222',
  },
  levelDescription: {
    marginTop: 0,
    color: '#F5A047',
    fontSize: 12,
    lineHeight: 17,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 24,
  },
  statCard: {
    flex: 1,
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: '#171717',
    shadowColor: '#706050',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
  },
  statValue: {
    color: '#F28C28',
    fontSize: 20,
    fontWeight: '600',
  },
  statLabel: {
    marginTop: 2,
    color: '#AAA39A',
    fontSize: 14,
  },
  profileSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 25,
    marginBottom: 10,
  },
  profileSectionTitle: {
    color: '#F3F0EB',
    fontSize: 18,
    fontWeight: '700',
  },
  achievementCount: {
    color: '#F5A047',
    fontSize: 12,
    fontWeight: '600',
  },
  achievementsCard: {
    height: 108,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 24,
    backgroundColor: '#202020',
  },
  achievementsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  achievementBadge: {
    width: 72,
    alignItems: 'center',
  },
  achievementIconWrap: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
  },
  unlockedAchievement: {
    backgroundColor: '#F28C28',
  },
  lockedAchievement: {
    borderWidth: 1.5,
    borderColor: '#39332D',
    backgroundColor: '#202020',
  },
  achievementIcon: {
    width: 25,
    height: 25,
  },
  achievementLabel: {
    maxWidth: 76,
    marginTop: 7,
    color: '#F3F0EB',
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  lockedAchievementLabel: {
    color: '#AAA39A',
  },
  pinnedPhotosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 23,
    marginBottom: 10,
  },
  pinnedIcon: {
    width: 20,
    height: 20,
  },
  pinnedPhotosCard: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 24,
    backgroundColor: '#202020',
  },
  pinnedEntriesList: {
    gap: 10,
    paddingRight: 4,
  },
  pinnedEntryTile: {
    width: 156,
    padding: 8,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 16,
    backgroundColor: '#29231D',
  },
  pinnedEntryMediaFrame: {
    position: 'relative',
    width: '100%',
    height: 100,
    overflow: 'hidden',
    borderRadius: 11,
    backgroundColor: '#202020',
  },
  pinnedEntryMedia: {
    width: '100%',
    height: '100%',
    backgroundColor: '#202020',
  },
  pinnedEntryPinButton: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  pinnedEntryTitle: {
    marginTop: 7,
    color: '#F3F0EB',
    fontSize: 12,
    fontWeight: '600',
  },
  pinnedPhotosIconWrap: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: '#29231D',
  },
  pinnedPhotosIcon: {
    width: 30,
    height: 30,
  },
  pinnedPhotosTitle: {
    marginTop: 10,
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  pinnedPhotosDescription: {
    maxWidth: 270,
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  contentScroll: {
    flex: 1,
  },
  pageHeading: {
    marginBottom: 18,
  },
  chatHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    color: '#F3F0EB',
    fontSize: 27,
    fontWeight: '600',
  },
  pageSubtitle: {
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 14,
  },
  leaderboardMessage: {
    marginTop: 12,
    color: '#AAA39A',
    fontSize: 13,
  },
  periodButton: {
    minWidth: 74,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
  },
  selectedPeriodButton: {
    backgroundColor: '#F28C28',
  },
  periodButtonText: {
    color: '#AAA39A',
    fontSize: 14,
  },
  selectedPeriodButtonText: {
    color: '#171717',
    fontWeight: '600',
  },
  leaderboardContent: {
    paddingTop: 42,
    paddingHorizontal: 18,
    paddingBottom: 20,
  },
  periodSwitch: {
    height: 44,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 22,
    backgroundColor: '#222222',
  },
  podium: {
    height: 194,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    marginTop: 22,
    paddingHorizontal: 2,
  },
  podiumColumn: {
    flex: 1,
    alignItems: 'center',
  },
  winnerColumn: {
    marginBottom: 0,
  },
  runnerUpColumn: {
    marginBottom: 0,
  },
  podiumAvatar: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#393939',
    borderRadius: 24,
  },
  winnerAvatar: {
    width: 58,
    height: 58,
    borderWidth: 3,
    borderColor: '#FFD7A3',
    borderRadius: 29,
  },
  podiumInitial: {
    color: '#171717',
    fontSize: 19,
    fontWeight: '600',
  },
  podiumName: {
    maxWidth: '100%',
    marginTop: 6,
    color: '#F3F0EB',
    fontSize: 14,
    fontWeight: '600',
  },
  podiumScore: {
    marginTop: 2,
    color: '#AAA39A',
    fontSize: 11,
  },
  podiumStep: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  firstPlaceStep: {
    height: 70,
    backgroundColor: '#3A2919',
  },
  otherPlaceStep: {
    height: 52,
    backgroundColor: '#202020',
  },
  podiumRank: {
    color: '#F5A047',
    fontSize: 22,
    fontWeight: '700',
  },
  yourRankCard: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: '#FFD8A8',
    borderRadius: 22,
    backgroundColor: '#202020',
  },
  rankNumber: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#3A2919',
  },
  rankNumberText: {
    color: '#F5A047',
    fontSize: 14,
    fontWeight: '700',
  },
  rankPlayer: {
    flex: 1,
    marginLeft: 10,
  },
  rankPlayerName: {
    color: '#F3F0EB',
    fontSize: 15,
    fontWeight: '600',
  },
  youLabel: {
    color: '#F28C28',
    fontWeight: '400',
  },
  rankPlayerSubtext: {
    marginTop: 2,
    color: '#AAA39A',
    fontSize: 11,
  },
  rankPoints: {
    color: '#F5A047',
    fontSize: 13,
    fontWeight: '600',
  },
  listHeading: {
    marginTop: 22,
    marginBottom: 8,
    color: '#F3F0EB',
    fontSize: 17,
    fontWeight: '600',
  },
  rankingList: {
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: '#202020',
  },
  rankingRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F2E3D0',
  },
  rankingRowLast: {
    borderBottomWidth: 0,
  },
  rankingPlace: {
    width: 28,
    color: '#AAA39A',
    fontSize: 14,
    fontWeight: '600',
  },
  rankingAvatar: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: '#332719',
  },
  rankingInitial: {
    color: '#D2CCC4',
    fontSize: 14,
    fontWeight: '600',
  },
  rankingName: {
    flex: 1,
    marginLeft: 10,
    color: '#F3F0EB',
    fontSize: 14,
  },
  rankingScore: {
    color: '#AAA39A',
    fontSize: 12,
  },
  battlesContent: {
    paddingTop: 36,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  battlesHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  battlesHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notificationsButton: {
    position: 'relative',
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#29231D',
  },
  notificationsBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderRadius: 9,
    backgroundColor: '#F28C28',
  },
  notificationsBadgeText: {
    color: '#171717',
    fontSize: 9,
    fontWeight: '800',
  },
  notificationsOverlay: {
    flex: 1,
    alignItems: 'flex-end',
    paddingTop: 78,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
  },
  notificationsMenu: {
    width: '100%',
    maxWidth: 360,
    maxHeight: 470,
    padding: 16,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 20,
    backgroundColor: '#222222',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  notificationsMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  notificationsMenuTitle: {
    color: '#F3F0EB',
    fontSize: 18,
    fontWeight: '700',
  },
  notificationsCloseButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#332719',
  },
  notificationsCloseText: {
    color: '#D2CCC4',
    fontSize: 21,
    lineHeight: 23,
  },
  notificationsEmpty: {
    paddingVertical: 22,
    color: '#AAA39A',
    fontSize: 14,
    textAlign: 'center',
  },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: '#332719',
  },
  notificationIcon: {
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationCopy: {
    flex: 1,
  },
  notificationTitle: {
    color: '#F3F0EB',
    fontSize: 13,
    fontWeight: '700',
  },
  notificationBody: {
    marginTop: 3,
    color: '#AAA39A',
    fontSize: 12,
    lineHeight: 17,
  },
  battleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  battleCreatorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  battleCreatorText: {
    color: '#AAA39A',
    fontSize: 12,
    fontWeight: '500',
  },
  battleCreatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    marginBottom: 4,
  },
  battlesTitle: {
    color: '#F3F0EB',
    fontSize: 25,
    fontWeight: '700',
  },
  battleFilters: {
    height: 50,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 25,
    backgroundColor: '#222222',
  },
  battleFilter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  selectedBattleFilter: {
    backgroundColor: '#F28C28',
  },
  battleFilterText: {
    color: '#AAA39A',
    fontSize: 14,
    fontWeight: '500',
  },
  selectedBattleFilterText: {
    color: '#171717',
    fontWeight: '600',
  },
  battleCategoryFilters: {
    gap: 8,
    paddingTop: 14,
    paddingBottom: 2,
  },
  battleCategoryFilter: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 15,
    borderRadius: 19,
    backgroundColor: '#222222',
  },
  selectedBattleCategoryFilter: {
    backgroundColor: '#F28C28',
  },
  battleCategoryFilterText: {
    color: '#AAA39A',
    fontSize: 13,
    fontWeight: '500',
  },
  selectedBattleCategoryFilterText: {
    color: '#171717',
    fontWeight: '600',
  },
  battleCard: {
    marginTop: 16,
    borderRadius: 24,
    backgroundColor: '#222222',
    borderWidth: 1,
    borderColor: '#332719',
    overflow: 'hidden',
    shadowColor: '#706050',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  battleHero: {
    position: 'relative',
    width: '100%',
    height: 188,
    backgroundColor: '#29231D',
    overflow: 'hidden',
  },
  battleHeroMedia: {
    width: '100%',
    height: '100%',
  },
  battleHeroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#29231D',
  },
  battleHeroGlow: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#3A2919',
  },
  battleHeroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  battleHeroTopRow: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  battleHeroIdentity: {
    flexShrink: 1,
    gap: 5,
  },
  battleAuthorPillWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  battleHeroTime: {
    alignSelf: 'flex-start',
    maxWidth: 250,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: 'rgba(23, 23, 23, 0.78)',
    color: '#F3F0EB',
    fontSize: 11,
    fontWeight: '500',
  },
  battleHeroTimeLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: '#C7DFEF',
  },
  battleAuthorAvatarRing: {
    zIndex: 2,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: '#171717',
    backgroundColor: '#171717',
  },
  battleAuthorAvatarRingLight: {
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
  },
  battleAuthorNamePill: {
    marginLeft: -10,
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#FFE6C7',
    maxWidth: 210,
  },
  battleAuthorNamePillWinner: {
    backgroundColor: '#F28C28',
  },
  battleAuthorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  battleAuthorNameText: {
    flexShrink: 1,
    color: '#171717',
    fontSize: 13,
    fontWeight: '700',
  },
  battleAuthorWinnerText: {
    color: '#171717',
  },
  battleHeroBottomRow: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  battleCategoryOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#171717',
    borderWidth: 1,
    borderColor: '#49321F',
  },
  battleCategoryOverlayText: {
    color: '#F3F0EB',
    fontSize: 12,
    fontWeight: '600',
  },
  battleCardBody: {
    padding: 16,
  },
  battleCategory: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#222222',
  },
  battleCategoryText: {
    color: '#AAA39A',
    fontSize: 12,
    fontWeight: '500',
  },
  battleTitle: {
    color: '#F3F0EB',
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 24,
  },
  battleDescription: {
    marginTop: 8,
    color: '#D2CCC4',
    fontSize: 14,
    lineHeight: 20,
  },
  moreLinkButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 2,
  },
  moreLinkText: {
    color: '#F5A047',
    fontSize: 13,
    fontWeight: '600',
  },
  battleOwner: {
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 12,
  },
  battleArtwork: {
    width: '100%',
    height: 170,
    marginTop: 12,
    borderRadius: 16,
  },
  resultsSection: {
    marginTop: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#38302A',
    borderRadius: 18,
    backgroundColor: '#2A2118',
  },
  resultsHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  resultsHeading: {
    color: '#FFAA45',
    fontSize: 15,
    fontWeight: '700',
  },
  resultsEmptyText: {
    color: '#AAA39A',
    fontSize: 13,
  },
  winnerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  winnerMedia: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  winnerInfo: {
    flex: 1,
    gap: 4,
  },
  winnerName: {
    color: '#F3F0EB',
    fontSize: 16,
    fontWeight: '700',
  },
  winnerVotes: {
    color: '#F5A047',
    fontSize: 13,
    fontWeight: '600',
  },
  podiumList: {
    marginTop: 4,
    gap: 6,
  },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  podiumPlace: {
    width: 24,
    color: '#D2CCC4',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  podiumFirstPlace: {
    color: '#FFAA45',
  },
  scoreSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  podiumVotesWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  scoreStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  podiumRowName: {
    flex: 1,
    color: '#D2CCC4',
    fontSize: 13,
  },
  podiumVotes: {
    color: '#AAA39A',
    fontSize: 12,
  },
  entriesSection: {
    marginTop: 14,
  },
  entriesHeading: {
    marginBottom: 8,
    color: '#F3F0EB',
    fontSize: 13,
    fontWeight: '600',
  },
  entriesList: {
    gap: 10,
    paddingRight: 4,
  },
  entryCard: {
    width: 210,
    padding: 8,
    borderRadius: 16,
    backgroundColor: '#29231D',
    borderWidth: 1,
    borderColor: '#49321F',
  },
  entryMediaFrame: {
    position: 'relative',
    width: '100%',
    height: 120,
  },
  entryMedia: {
    width: '100%',
    height: 120,
    borderRadius: 11,
    backgroundColor: '#202020',
  },
  entryPinButton: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  entryMediaFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#202020',
  },
  entryMediaFallbackText: {
    color: '#AAA39A',
    fontSize: 11,
    fontWeight: '500',
  },
  entryCreatorRow: {
    position: 'relative',
    minHeight: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 28,
  },
  entryCreatorName: {
    flexShrink: 1,
    maxWidth: '100%',
    marginTop: 0,
    textAlign: 'center',
  },
  entryReportAction: {
    position: 'absolute',
    right: 0,
  },
  entryCreator: {
    marginTop: 8,
    color: '#F3F0EB',
    fontSize: 12,
    fontWeight: '600',
  },
  voteChoices: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  voteChoice: {
    minHeight: 34,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 12,
    backgroundColor: '#3A3530',
  },
  readOnlyVotePill: {
    minHeight: 34,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#49321F',
    backgroundColor: '#222222',
  },
  readOnlyVoteText: {
    color: '#F3F0EB',
    fontSize: 12,
    fontWeight: '600',
  },
  likeSelected: {
    backgroundColor: '#F28C28',
  },
  dislikeSelected: {
    backgroundColor: '#DF4444',
  },
  voteChoiceText: {
    color: '#F3F0EB',
    fontSize: 12,
    fontWeight: '600',
  },
  voteSelectedText: {
    color: '#171717',
  },
  dislikeSelectedText: {
    color: '#FFFFFF',
  },
  voteError: {
    marginTop: 4,
    color: '#FF9B86',
    fontSize: 11,
  },
  battleJoinButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#F28C28',
  },
  joinedBattleButton: {
    backgroundColor: '#3A3530',
  },
  battleJoinButtonText: {
    color: '#171717',
    fontSize: 13,
    fontWeight: '700',
  },
  joinedBattleButtonText: {
    color: '#F3F0EB',
  },
  participationOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  participationSheet: {
    width: '100%',
    maxWidth: 360,
    padding: 24,
    borderRadius: 24,
    backgroundColor: '#171717',
  },
  closeParticipationButton: {
    position: 'absolute',
    top: 12,
    right: 14,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeParticipationText: {
    color: '#AAA39A',
    fontSize: 30,
    lineHeight: 30,
  },
  participationTitle: {
    color: '#F3F0EB',
    fontSize: 20,
    fontWeight: '700',
  },
  participationSubtitle: {
    marginTop: 6,
    marginBottom: 18,
    color: '#AAA39A',
    fontSize: 13,
  },
  participationError: {
    marginBottom: 8,
    color: '#FF9B86',
    fontSize: 12,
  },
  participationAction: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingHorizontal: 16,
    borderRadius: 15,
    backgroundColor: '#222222',
  },
  participationActionText: {
    color: '#F3F0EB',
    fontSize: 15,
    fontWeight: '600',
  },
  endBattleBox: {
    marginTop: 12,
    gap: 8,
  },
  endBattleButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#49321F',
    backgroundColor: '#222222',
  },
  endBattleButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  endBattleButtonText: {
    color: '#F28C28',
    fontSize: 13,
    fontWeight: '700',
  },
  endBattleQuestion: {
    color: '#D2CCC4',
    fontSize: 13,
    lineHeight: 18,
  },
  endBattleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  endBattleCancel: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#3A3530',
  },
  endBattleCancelText: {
    color: '#F3F0EB',
    fontSize: 13,
    fontWeight: '700',
  },
  endBattleConfirm: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#F28C28',
  },
  endBattleConfirmText: {
    color: '#171717',
    fontSize: 13,
    fontWeight: '700',
  },
  endBattleError: {
    color: '#FF8A80',
    fontSize: 12,
  },
  battleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#332719',
  },
  battleFooterStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  battleFooterStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  battleFooterStatText: {
    color: '#F3F0EB',
    fontSize: 13,
    fontWeight: '600',
  },
  battleMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 7,
  },
  battleMetaText: {
    color: '#AAA39A',
    fontSize: 12,
  },
  battleJoinButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  battleJoinedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  battleJoined: {
    color: '#F5A047',
    fontSize: 12,
    fontWeight: '600',
  },
  battleResult: {
    alignItems: 'center',
    marginTop: 20,
  },
  battleAvatar: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#F28C28',
  },
  battleAvatarText: {
    color: '#171717',
    fontSize: 12,
    fontWeight: '700',
  },
  battleScore: {
    marginTop: 4,
    color: '#AAA39A',
    fontSize: 13,
  },
  battleRank: {
    width: 84,
    height: 70,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 7,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: '#D96B0B',
  },
  battleRankText: {
    color: '#171717',
    fontSize: 18,
    fontWeight: '700',
  },
  chatListContent: {
    paddingTop: 42,
    paddingHorizontal: 18,
    paddingBottom: 20,
  },
  chatSearch: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 22,
    backgroundColor: '#202020',
  },
  chatSearchIcon: {
    width: 22,
    height: 22,
  },
  chatSearchInput: {
    flex: 1,
    height: '100%',
    marginLeft: 8,
    color: '#D2CCC4',
    fontSize: 14,
  },
  chatFilters: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  conversationList: {
    marginTop: 10,
  },
  chatStatus: {
    marginTop: 18,
    color: '#AAA39A',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  chatEmptyState: {
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  chatError: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    color: '#B84235',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: '#29231D',
  },
  retryButtonText: {
    color: '#F5A047',
    fontSize: 13,
    fontWeight: '600',
  },
  conversationRow: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F2E3D0',
  },
  chatAvatar: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 25,
  },
  chatAvatarText: {
    color: '#171717',
    fontSize: 20,
    fontWeight: '600',
  },
  conversationInfo: {
    flex: 1,
    marginLeft: 12,
  },
  conversationTopline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  conversationName: {
    color: '#F3F0EB',
    fontSize: 15,
    fontWeight: '600',
  },
  conversationTime: {
    color: '#AAA39A',
    fontSize: 11,
  },
  conversationBottomline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  conversationPreview: {
    flex: 1,
    marginRight: 8,
    color: '#AAA39A',
    fontSize: 13,
  },
  unreadPreview: {
    color: '#D2CCC4',
    fontWeight: '500',
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: '#F28C28',
  },
  unreadBadgeText: {
    color: '#171717',
    fontSize: 11,
    fontWeight: '600',
  },
  chatScreen: {
    flex: 1,
    paddingTop: 38,
  },
  chatKeyboard: {
    flex: 1,
  },
  chatHeader: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F2E3D0',
  },
  chatHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  chatBackButton: {
    width: 34,
    height: 42,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  chatBackArrow: {
    color: '#F5A047',
    fontSize: 36,
    lineHeight: 40,
  },
  chatHeaderInfo: {
    marginLeft: 10,
  },
  chatHeaderName: {
    color: '#F3F0EB',
    fontSize: 16,
    fontWeight: '600',
  },
  chatOnline: {
    marginTop: 2,
    color: '#AAA39A',
    fontSize: 12,
  },
  messageScroll: {
    flex: 1,
  },
  messageList: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 16,
  },
  chatDate: {
    alignSelf: 'center',
    marginBottom: 18,
    color: '#AAA39A',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1,
  },
  messageLine: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  incomingMessageLine: {
    justifyContent: 'flex-start',
  },
  outgoingMessageLine: {
    justifyContent: 'flex-end',
  },
  messageBubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 7,
    borderRadius: 18,
  },
  incomingMessageBubble: {
    borderBottomLeftRadius: 5,
    backgroundColor: '#222222',
  },
  outgoingMessageBubble: {
    borderBottomRightRadius: 5,
    backgroundColor: '#F28C28',
  },
  messageText: {
    color: '#F3F0EB',
    fontSize: 14,
    lineHeight: 20,
  },
  outgoingMessageText: {
    color: '#171717',
  },
  messageTime: {
    alignSelf: 'flex-end',
    marginTop: 3,
    color: '#AAA39A',
    fontSize: 10,
  },
  outgoingMessageTime: {
    color: '#171717',
  },
  composer: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginVertical: 10,
    padding: 5,
    borderWidth: 1,
    borderColor: '#49321F',
    borderRadius: 28,
    backgroundColor: '#202020',
  },
  composerInput: {
    flex: 1,
    height: 42,
    paddingHorizontal: 12,
    color: '#F3F0EB',
    fontSize: 14,
  },
  sendButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#F28C28',
  },
  disabledSendButton: {
    backgroundColor: '#3A3530',
  },
  disabledSendButtonText: {
    color: '#AAA39A',
  },
  sendButtonText: {
    marginTop: -2,
    color: '#171717',
    fontSize: 26,
    fontWeight: '600',
  },
  bottomBar: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 6,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 62,
  },
  createButton: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#393939',
    borderRadius: 31,
    backgroundColor: '#F28C28',
  },
});
