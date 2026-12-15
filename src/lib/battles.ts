import AsyncStorage from '@react-native-async-storage/async-storage';

import type { BattleMediaType } from '@/components/battle-media';
import { formatTimeLeft, t, type TranslationKey } from '@/lib/i18n';
import {
  resolveMediaUploadPayload,
  type PickedMediaAsset,
} from '@/lib/media-upload';
import { isNetworkUnavailableError } from '@/lib/network-errors';
import { supabase } from '@/lib/supabase';

/**
 * Battle lifecycle (SCRUM-34):
 * - open:   players submit entries and vote on other players' entries
 * - active: entries are closed; voting continues for 24 hours
 * - ended:  voting is closed and results are final

 * The configured duration is for entries. The battle ends 24 hours after endsAt.
 */
export type BattleStatus = 'open' | 'active' | 'ended';
export type BattleVoteType = 'like' | 'dislike';

export const BATTLE_DURATION_OPTIONS = [
  { minutes: 10, time: '10 minutes' },
  { minutes: 30, time: '30 minutes' },
  { minutes: 60, time: '1 hour' },
  { minutes: 720, time: '12 hours' },
  { minutes: 1440, time: '24 hours' },
  { minutes: 4320, time: '3 days' },
] as const;
export type BattleDurationMinutes = (typeof BATTLE_DURATION_OPTIONS)[number]['minutes'];

export function getBattleDurationTime(durationMinutes: number) {
  const option = BATTLE_DURATION_OPTIONS.find(({ minutes }) => minutes === durationMinutes);
  if (option) {
    return option.time;
  }
  if (durationMinutes % 1440 === 0) {
    return `${durationMinutes / 1440} days`;
  }
  if (durationMinutes % 60 === 0) {
    return `${durationMinutes / 60} hours`;
  }
  return `${durationMinutes} minutes`;
}

const BATTLE_STATUS_LABEL_KEYS: Record<BattleStatus, TranslationKey> = {
  open: 'Open',
  active: 'Voting',
  ended: 'Ended',
};

/** Name of a stage in the current language: "Open" / "Відкритий". */
export function getBattleStatusLabel(status: BattleStatus) {
  return t(BATTLE_STATUS_LABEL_KEYS[status]);
}

type BattleTiming = { createdAt?: string; endsAt?: string };

function parseTime(value?: string) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
}

/** Deadline for submitting entries. */
export function getEntryDeadline(battle: BattleTiming): number | null {
  const endsAt = parseTime(battle.endsAt);
  return endsAt;
}

/** Moment when voting closes, 24 hours after entries close. */
export function getVotingEndsAt(battle: BattleTiming): number | null {
  const startsAt = getEntryDeadline(battle);
  return startsAt === null ? null : startsAt + 24 * 60 * 60 * 1000;
}

/** Status of a battle at a given moment, worked out from its dates. */
export function getBattleStatus(battle: BattleTiming, now = Date.now()): BattleStatus {
  const endsAt = parseTime(battle.endsAt);
  if (endsAt === null) {
    // Battles without dates (old local data, demo cards) stay open.
    return 'open';
  }
  if (now >= endsAt + 24 * 60 * 60 * 1000) {
    return 'ended';
  }
  return now >= endsAt ? 'active' : 'open';
}

/** Time left until the current stage changes, e.g. "1d 4h", "5h 11m", "12m" (or "1д 4год"). */
export function getBattleTimeLeft(battle: BattleTiming, now = Date.now()): string | null {
  const status = getBattleStatus(battle, now);
  const target =
    status === 'open' ? getEntryDeadline(battle) : status === 'active' ? getVotingEndsAt(battle) : null;
  if (target === null) {
    return null;
  }
  const minutes = Math.max(1, Math.ceil((target - now) / 60_000));
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const restMinutes = minutes % 60;
  return formatTimeLeft(days, hours, restMinutes);
}

/** Short line for a battle card, e.g. "Entries close in 5h 11m". */
export function describeBattleStatus(battle: BattleTiming, now = Date.now()): string {
  const status = getBattleStatus(battle, now);
  const timeLeft = getBattleTimeLeft(battle, now);
  if (status === 'open') {
    return timeLeft ? t('Entries close in {time}', { time: timeLeft }) : t('Open for entries');
  }
  if (status === 'active') {
    return timeLeft ? t('Voting ends in {time}', { time: timeLeft }) : t('Voting');
  }
  return t('Ended');
}

export class BattleClosedError extends Error {
  constructor() {
    super('Entries for this battle are closed.');
    this.name = 'BattleClosedError';
  }
}

export type UserBattle = {
  id: string;
  owner: string;
  /** Account id of the owner (shared battles only), used for reports. */
  ownerId?: string;
  title: string;
  category: string;
  icon: string;
  rules: string;
  time: string;
  artworkUrl?: string;
  artworkMediaType?: BattleMediaType;
  entries?: UserBattleEntry[];
  joined?: boolean;
  players: number;
  score: number;
  rank: number;
  status: BattleStatus;
  createdAt: string;
  endsAt?: string;
};

export type UserBattleEntry = {
  id: string;
  creator: string;
  /** Account id of the author (shared battles only), used for reports. */
  creatorId?: string;
  isMine?: boolean;
  mediaUrl: string;
  mediaType: BattleMediaType;
  likes: number;
  dislikes: number;
  score: number;
  myVote: BattleVoteType | null;
};

export type PinnedBattleEntry = Pick<
  UserBattleEntry,
  'id' | 'creator' | 'mediaUrl' | 'mediaType'
> & {
  battleId: string;
  battleTitle: string;
};

type MineData = {
  pinnedIds: string[];
  pinnedEntries: PinnedBattleEntry[];
  createdBattles: UserBattle[];
};

const legacyStoragePrefix = 'hamster-battle:mine:';
const legacyLocalBattlesKey = 'hamster-battle:local-battles';
const storagePrefix = 'hamster-battle:mine:v2:';
const localBattlesKey = 'hamster-battle:local-battles:v2';
let legacyCacheCleanup: Promise<void> | null = null;

function clearLegacyBattleCache() {
  if (!legacyCacheCleanup) {
    legacyCacheCleanup = AsyncStorage.getAllKeys().then(async (keys) => {
      const staleKeys = keys.filter(
        (key) =>
          (key.startsWith(legacyStoragePrefix) && !key.startsWith(storagePrefix)) ||
          key === legacyLocalBattlesKey
      );
      if (staleKeys.length > 0) {
        await AsyncStorage.multiRemove(staleKeys);
      }
    });
  }
  return legacyCacheCleanup;
}

function storageKey(user: string) {
  return `${storagePrefix}${encodeURIComponent(user.trim().toLowerCase() || 'player')}`;
}

export async function addBattleEntry(
  battleId: string,
  artwork: string | PickedMediaAsset,
  mediaType: BattleMediaType,
  creator: string
): Promise<UserBattleEntry> {
  const artworkUri = typeof artwork === 'string' ? artwork : artwork.uri;
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user || !isUuid(battleId)) {
    return {
      id: `local-${Date.now()}`,
      creator,
      isMine: true,
      mediaUrl: artworkUri,
      mediaType,
      likes: 0,
      dislikes: 0,
      score: 0,
      myVote: null,
    };
  }

  const { data: battleTiming, error: timingError } = await supabase
    .from('battles')
    .select('created_at, ends_at')
    .eq('id', battleId)
    .maybeSingle();
  if (timingError && !isSupabaseSetupError(timingError)) {
    throw timingError;
  }
  if (
    battleTiming &&
    getBattleStatus({ createdAt: battleTiming.created_at, endsAt: battleTiming.ends_at }) !== 'open'
  ) {
    throw new BattleClosedError();
  }

  const payload = await resolveMediaUploadPayload(artwork, mediaType);
  const artworkPath = `${user.id}/entries/${Date.now()}.${payload.extension}`;
  const { error: uploadError } = await supabase.storage
    .from('battle-artwork')
    .upload(artworkPath, payload.bodyBuffer, {
      upsert: false,
      contentType: payload.contentType,
    });
  if (uploadError) {
    if (isSupabaseSetupError(uploadError)) {
      return {
        id: `local-${Date.now()}`,
        creator,
        isMine: true,
        mediaUrl: payload.dataUrl ?? artworkUri,
        mediaType,
        likes: 0,
        dislikes: 0,
        score: 0,
        myVote: null,
      };
    }
    throw uploadError;
  }

  const { data: artworkUrlData } = supabase.storage.from('battle-artwork').getPublicUrl(artworkPath);
  const artworkUrl = artworkUrlData.publicUrl;
  const { data: entryData, error: entryError } = await supabase
    .from('battle_entries')
    .insert({
      battle_id: battleId,
      creator_id: user.id,
      artwork_url: artworkUrl,
      media_type: mediaType,
    })
    .select('id')
    .single();
  if (entryError) {
    if (isSupabaseSetupError(entryError)) {
      return {
        id: `local-${Date.now()}`,
        creator,
        isMine: true,
        mediaUrl: payload.dataUrl ?? artworkUri,
        mediaType,
        likes: 0,
        dislikes: 0,
        score: 0,
        myVote: null,
      };
    }
    throw entryError;
  }

  return {
    id: entryData.id,
    creator,
    isMine: true,
    mediaUrl: artworkUrl,
    mediaType,
    likes: 0,
    dislikes: 0,
    score: 0,
    myVote: null,
  };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isSupabaseSetupError(error: { code?: string; message?: string }) {
  return error.code === 'PGRST205' || error.message?.toLowerCase().includes('bucket not found');
}

async function readMineData(user: string): Promise<MineData> {
  await clearLegacyBattleCache();
  try {
    const value = await AsyncStorage.getItem(storageKey(user));
    if (!value) {
      return { pinnedIds: [], pinnedEntries: [], createdBattles: [] };
    }

    const parsed = JSON.parse(value) as Partial<MineData>;
    return {
      pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds : [],
      pinnedEntries: Array.isArray(parsed.pinnedEntries) ? parsed.pinnedEntries : [],
      createdBattles: Array.isArray(parsed.createdBattles) ? parsed.createdBattles : [],
    };
  } catch {
    return { pinnedIds: [], pinnedEntries: [], createdBattles: [] };
  }
}

async function writeMineData(user: string, data: MineData) {
  await clearLegacyBattleCache();
  await AsyncStorage.setItem(storageKey(user), JSON.stringify(data));
}

async function readLocalBattles(): Promise<UserBattle[]> {
  await clearLegacyBattleCache();
  try {
    const value = await AsyncStorage.getItem(localBattlesKey);
    if (!value) {
      return [];
    }

    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalBattle(battle: UserBattle) {
  const battles = await readLocalBattles();
  await AsyncStorage.setItem(
    localBattlesKey,
    JSON.stringify([battle, ...battles.filter((item) => item.id !== battle.id)])
  );
}

export async function getMineData(user: string) {
  return readMineData(user);
}

export async function renameMineData(previousUser: string, nextUser: string) {
  const previousKey = storageKey(previousUser);
  const nextKey = storageKey(nextUser);
  if (previousKey === nextKey) {
    return;
  }

  const previousValue = await AsyncStorage.getItem(previousKey);
  if (!previousValue) {
    return;
  }

  const previousData = await readMineData(previousUser);
  const nextData = await readMineData(nextUser);
  const previousBattleIds = new Set(previousData.createdBattles.map((battle) => battle.id));
  const pinnedEntriesById = new Map(
    [...nextData.pinnedEntries, ...previousData.pinnedEntries].map(
      (entry) => [entry.id, entry] as const
    )
  );
  await writeMineData(nextUser, {
    pinnedIds: [...new Set([...previousData.pinnedIds, ...nextData.pinnedIds])],
    pinnedEntries: [...pinnedEntriesById.values()],
    createdBattles: [
      ...previousData.createdBattles,
      ...nextData.createdBattles.filter((battle) => !previousBattleIds.has(battle.id)),
    ],
  });
  await AsyncStorage.removeItem(previousKey);
}

export async function setBattlePinned(user: string, battleId: string, pinned: boolean) {
  const data = await readMineData(user);
  const pinnedIds = new Set(data.pinnedIds);

  if (pinned) {
    pinnedIds.add(battleId);
  } else {
    pinnedIds.delete(battleId);
  }

  await writeMineData(user, { ...data, pinnedIds: [...pinnedIds] });
}

export async function setPinnedBattleEntry(
  user: string,
  entry: PinnedBattleEntry,
  pinned: boolean
) {
  const data = await readMineData(user);
  const pinnedEntries = pinned
    ? [entry, ...data.pinnedEntries.filter((item) => item.id !== entry.id)]
    : data.pinnedEntries.filter((item) => item.id !== entry.id);
  await writeMineData(user, { ...data, pinnedEntries });
}

export async function saveCreatedBattle(user: string, battle: UserBattle) {
  const data = await readMineData(user);
  await writeMineData(user, {
    pinnedIds: data.pinnedIds,
    pinnedEntries: data.pinnedEntries,
    createdBattles: [battle, ...data.createdBattles.filter((item) => item.id !== battle.id)],
  });
  await writeLocalBattle(battle);
}

export type CreateBattleInput = {
  title: string;
  category: string;
  customCategory?: string;
  durationMinutes: BattleDurationMinutes;
  artworkUri: string;
  artworkAsset?: PickedMediaAsset;
  mediaType: BattleMediaType;
  owner: string;
};

export async function createBattleWithEntry(input: CreateBattleInput): Promise<UserBattle | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) {
    return null;
  }

  const selectedDuration = BATTLE_DURATION_OPTIONS.find(
    ({ minutes }) => minutes === input.durationMinutes
  );
  if (!selectedDuration) {
    throw new RangeError('Unsupported battle duration.');
  }
  const durationDays = Math.ceil(input.durationMinutes / 1440);
  const endsAt = new Date(Date.now() + input.durationMinutes * 60_000).toISOString();
  const payload = await resolveMediaUploadPayload(input.artworkAsset ?? input.artworkUri, input.mediaType);
  const artworkPath = `${user.id}/${Date.now()}.${payload.extension}`;
  const { error: uploadError } = await supabase.storage
    .from('battle-artwork')
    .upload(artworkPath, payload.bodyBuffer, {
      upsert: false,
      contentType: payload.contentType,
    });
  if (uploadError) {
    throw uploadError;
  }

  const { data: artworkUrlData } = supabase.storage.from('battle-artwork').getPublicUrl(artworkPath);
  const { data: battleData, error: battleError } = await supabase
    .from('battles')
    .insert({
      owner_id: user.id,
      title: input.title.trim(),
      category: input.category,
      custom_category: input.customCategory?.trim() || null,
      duration_days: durationDays,
      duration_minutes: input.durationMinutes,
      ends_at: endsAt,
    })
    .select('id, created_at, ends_at')
    .single();
  if (battleError) {
    throw battleError;
  }

  const { data: entryData, error: entryError } = await supabase
    .from('battle_entries')
    .insert({
      battle_id: battleData.id,
      creator_id: user.id,
      artwork_url: artworkUrlData.publicUrl,
      media_type: input.mediaType,
    })
    .select('id')
    .single();
  if (entryError) {
    throw entryError;
  }

  return {
    id: battleData.id,
    owner: input.owner,
    title: input.title.trim(),
    category: input.category,
    icon: categoryIcon(input.category),
    rules: input.customCategory?.trim() ?? '',
    time: selectedDuration.time,
    artworkUrl: artworkUrlData.publicUrl,
    artworkMediaType: input.mediaType,
    entries: [
      {
        id: entryData.id,
        creator: input.owner,
        isMine: true,
        mediaUrl: artworkUrlData.publicUrl,
        mediaType: input.mediaType,
        likes: 0,
        dislikes: 0,
        score: 0,
        myVote: null,
      },
    ],
    joined: true,
    players: 1,
    score: 0,
    rank: 0,
    status: 'open',
    createdAt: battleData.created_at,
    endsAt: battleData.ends_at,
  };
}

export async function getSharedBattles(userCacheKey: string): Promise<UserBattle[]> {
  const localBattles = await readLocalBattles();
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  const { data, error } = await supabase
    .from('battles')
    .select(
      'id, title, category, custom_category, duration_days, created_at, ends_at, owner_id, owner:profiles(nickname), battle_entries(id, creator_id, artwork_url, media_type, creator:profiles!battle_entries_creator_id_fkey(nickname), battle_entry_votes(vote_type))'
    )
    .order('created_at', { ascending: false });
  if (error) {
    if (isNetworkUnavailableError(error)) {
      console.info('Unable to refresh shared battles while the device is offline.');
    } else if (error.code !== 'PGRST205') {
      console.error('Failed to load shared battles:', error);
    }
    return localBattles;
  }

  const remoteEntryIds = (data ?? []).flatMap((battle) =>
    (Array.isArray(battle.battle_entries) ? battle.battle_entries : []).map((entry) => entry.id)
  );
  const myVotes = new Map<string, BattleVoteType>();
  if (userId && remoteEntryIds.length > 0) {
    const { data: votes, error: votesError } = await supabase
      .from('battle_entry_votes')
      .select('entry_id, vote_type')
      .eq('voter_id', userId)
      .in('entry_id', remoteEntryIds);
    if (votesError) {
      console.error('Failed to load battle entry votes:', votesError);
    } else {
      for (const vote of votes ?? []) {
        myVotes.set(vote.entry_id, vote.vote_type);
      }
    }
  }

  const remoteBattles: UserBattle[] = (data ?? []).map((battle) => {
    const owner = Array.isArray(battle.owner) ? battle.owner[0] : battle.owner;
    const entries = Array.isArray(battle.battle_entries) ? battle.battle_entries : [];
    const mappedEntries: UserBattleEntry[] = entries.map((entry) => {
      const creator = Array.isArray(entry.creator) ? entry.creator[0] : entry.creator;
      const votes = Array.isArray(entry.battle_entry_votes) ? entry.battle_entry_votes : [];
      const likes = votes.filter((vote) => vote.vote_type === 'like').length;
      const dislikes = votes.filter((vote) => vote.vote_type === 'dislike').length;
      return {
        id: entry.id,
        creator: creator?.nickname ?? 'Player',
        creatorId: entry.creator_id,
        isMine: entry.creator_id === userId,
        mediaUrl: entry.artwork_url,
        mediaType: entry.media_type === 'video' ? 'video' : 'image',
        likes,
        dislikes,
        score: likes - dislikes,
        myVote: myVotes.get(entry.id) ?? null,
      };
    });
    const durationMinutes = Math.round(
      (new Date(battle.ends_at).getTime() - new Date(battle.created_at).getTime()) / 60_000
    );
    return {
      id: battle.id,
      joined: userId ? entries.some((entry) => entry.creator_id === userId) : false,
      owner: owner?.nickname ?? 'Player',
      ownerId: battle.owner_id,
      title: battle.title,
      category: battle.category,
      icon: categoryIcon(battle.category),
      rules: battle.custom_category ?? '',
      time: getBattleDurationTime(durationMinutes),
      artworkUrl: mappedEntries[0]?.mediaUrl,
      artworkMediaType: mappedEntries[0]?.mediaType,
      entries: mappedEntries,
      players: entries.length,
      score: 0,
      rank: 0,
      status: getBattleStatus({ createdAt: battle.created_at, endsAt: battle.ends_at }),
      createdAt: battle.created_at,
      endsAt: battle.ends_at,
    };
  });
  const remoteIds = new Set(remoteBattles.map((battle) => battle.id));
  try {
    const mineData = await readMineData(userCacheKey);
    await writeMineData(userCacheKey, {
      pinnedIds: mineData.pinnedIds.filter((id) => remoteIds.has(id)),
      pinnedEntries: mineData.pinnedEntries.filter((entry) => remoteIds.has(entry.battleId)),
      createdBattles: mineData.createdBattles.filter((battle) => remoteIds.has(battle.id)),
    });
    const remainingLocalBattles = localBattles.filter((battle) => remoteIds.has(battle.id));
    if (remainingLocalBattles.length === 0) {
      await AsyncStorage.removeItem(localBattlesKey);
    } else {
      await AsyncStorage.setItem(localBattlesKey, JSON.stringify(remainingLocalBattles));
    }
  } catch (error) {
    console.error('Failed to remove stale local battles:', error);
  }
  return remoteBattles;
}

export async function setBattleEntryVote(entryId: string, vote: BattleVoteType | null) {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) {
    throw new Error('Sign in to vote on battle entries.');
  }

  const result = vote
    ? await supabase
        .from('battle_entry_votes')
        .upsert(
          {
            entry_id: entryId,
            voter_id: user.id,
            vote_type: vote,
          },
          { onConflict: 'entry_id,voter_id' }
        )
    : await supabase
          .from('battle_entry_votes')
          .delete()
          .eq('entry_id', entryId)
          .eq('voter_id', user.id);
  if (result.error) {
    throw result.error;
  }
}

/** SCRUM-75: the host (or a moderator) ends the battle now; the winner is counted from the current votes. */
export async function endBattle(battleId: string): Promise<string> {
  const { data, error } = await supabase.rpc('end_battle', { target_battle: battleId });
  if (error) {
    throw error;
  }
  return data as string;
}

export type BattleStanding = {
  entry: UserBattleEntry;
  /** 1 for the winner(s). Equal scores share a place: 1, 1, 3, ... */
  place: number;
};

/**
 * Ranks battle entries by net likes. Entries with the same score share a place,
 * so a tie for first place gives several winners. Players are never ranked by who
 * submitted first: early entries must not win ties.
 */
export function getBattleStandings(entries: UserBattleEntry[] = []): BattleStanding[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return sorted.map((entry) => ({
    entry,
    place: 1 + sorted.filter((other) => other.score > entry.score).length,
  }));
}

/** Entries that won the battle. Empty when there are no entries or no votes were cast. */
export function getBattleWinners(entries: UserBattleEntry[] = []): UserBattleEntry[] {
  return getBattleStandings(entries)
    .filter(
      (standing) =>
        standing.place === 1 && standing.entry.likes + standing.entry.dislikes > 0
    )
    .map((standing) => standing.entry);
}

function categoryIcon(category: string) {
  const icons: Record<string, string> = {
    Sport: 'sport',
    Sports: 'sport',
    Photo: 'photo',
    Art: 'art',
    Music: 'music',
    Gaming: 'gaming',
    Food: 'food',
    Other: 'other',
  };
  return icons[category] ?? 'other';
}
