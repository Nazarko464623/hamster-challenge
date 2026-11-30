import { supabase } from '@/lib/supabase';
import { isNetworkUnavailableError } from '@/lib/network-errors';

export type PlayerBattleStats = {
  id: string;
  nickname: string;
  lastActiveAt: string;
  points: number;
  weeklyPoints: number;
  wins: number;
  lastPlaces: number;
  entriesPlayed: number;
  entriesWithLikes: number;
  likesReceived: number;
  votesCast: number;
  likesCast: number;
  dislikesCast: number;
};

function mapStats(row: Record<string, unknown>): PlayerBattleStats {
  return {
    id: String(row.id),
    nickname: String(row.nickname),
    lastActiveAt: String(row.last_active_at),
    points: Number(row.points ?? 0),
    weeklyPoints: Number(row.weekly_points ?? 0),
    wins: Number(row.wins ?? 0),
    lastPlaces: Number(row.last_places ?? 0),
    entriesPlayed: Number(row.entries_played ?? 0),
    entriesWithLikes: Number(row.entries_with_likes ?? 0),
    likesReceived: Number(row.likes_received ?? 0),
    votesCast: Number(row.votes_cast ?? 0),
    likesCast: Number(row.likes_cast ?? 0),
    dislikesCast: Number(row.dislikes_cast ?? 0),
  };
}

const statsColumns =
  'id, nickname, last_active_at, points, weekly_points, wins, last_places, entries_played, entries_with_likes, likes_received, votes_cast, likes_cast, dislikes_cast';

export async function getPlayerBattleStats(userId: string): Promise<PlayerBattleStats> {
  const { data, error } = await supabase
    .from('player_battle_stats')
    .select(statsColumns)
    .eq('id', userId)
    .single();
  if (error) {
    throw error;
  }
  return mapStats(data);
}

export async function getActiveLeaderboard(
  period: 'week' | 'all-time'
): Promise<PlayerBattleStats[]> {
  const orderColumn = period === 'week' ? 'weekly_points' : 'points';
  const { data, error } = await supabase
    .from('active_player_battle_stats')
    .select(statsColumns)
    .order(orderColumn, { ascending: false })
    .order('nickname', { ascending: true })
    .limit(1000);
  if (error) {
    throw error;
  }
  return (data ?? []).map(mapStats);
}

export async function touchPlayerActivity() {
  const { error } = await supabase.rpc('touch_profile_activity');
  if (error) {
    if (isNetworkUnavailableError(error)) {
      console.info('Skipped profile activity update while the device is offline.');
      return;
    }
    throw error;
  }
}
