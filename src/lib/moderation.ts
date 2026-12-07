import { supabase } from '@/lib/supabase';

// SCRUM-65: reports and blocks. The database decides who the author of the content is and
// hides content automatically (see 20261207170000_reports_and_blocks.sql).

export type ReportContentType = 'entry' | 'battle' | 'message' | 'avatar' | 'profile';
export type ReportReason = 'sexual' | 'harassment' | 'violence' | 'spam' | 'stolen' | 'other';

export const REPORT_REASONS: ReportReason[] = [
  'sexual',
  'harassment',
  'violence',
  'spam',
  'stolen',
  'other',
];

export type ReportInput = {
  contentType: ReportContentType;
  /** Entry, battle or message id. Not needed for avatar and profile. */
  contentId?: string;
  /** The reported player (needed for avatar and profile). */
  targetUserId?: string;
  reason: ReportReason;
  details?: string;
};

/** Sends a report. Returns 'already' if this player has reported the same content before. */
export async function reportContent(input: ReportInput): Promise<'sent' | 'already'> {
  const { error } = await supabase.from('content_reports').insert({
    content_type: input.contentType,
    content_id: input.contentId ?? null,
    target_user_id: input.targetUserId ?? null,
    reason: input.reason,
    details: input.details?.trim() || null,
  });
  if (error) {
    if (error.code === '23505') {
      return 'already';
    }
    throw error;
  }
  return 'sent';
}

export async function blockPlayer(playerId: string) {
  const { error } = await supabase.from('player_blocks').insert({ blocked_id: playerId });
  if (error && error.code !== '23505') {
    throw error;
  }
}

export async function unblockPlayer(playerId: string) {
  const { error } = await supabase.from('player_blocks').delete().eq('blocked_id', playerId);
  if (error) {
    throw error;
  }
}

export type BlockedPlayer = { id: string; nickname: string };

export async function getBlockedPlayers(): Promise<BlockedPlayer[]> {
  const { data, error } = await supabase
    .from('player_blocks')
    .select('blocked_id, created_at, blocked:profiles!player_blocks_blocked_id_fkey(nickname)')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => {
    const blocked = Array.isArray(row.blocked) ? row.blocked[0] : row.blocked;
    return { id: row.blocked_id as string, nickname: blocked?.nickname ?? 'Player' };
  });
}

/** Ids of the players this player has blocked. Empty if blocks are not set up yet. */
export async function getBlockedIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from('player_blocks').select('blocked_id');
  if (error) {
    return new Set();
  }
  return new Set((data ?? []).map((row) => row.blocked_id as string));
}
