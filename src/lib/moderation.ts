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

// ---------------------------------------------------------------------------------------------
// SCRUM-66: moderation (see 20261207180000_moderation.sql)
// ---------------------------------------------------------------------------------------------

export async function isModerator(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_moderator');
  return !error && data === true;
}

export type PlayerStatus = {
  ban: { reason: string; endsAt: string | null } | null;
  warnings: { id: string; reason: string; createdAt: string }[];
};

/** Active ban and unseen warnings of the signed-in player. */
export async function getMyStatus(userId: string): Promise<PlayerStatus> {
  const { data, error } = await supabase
    .from('player_sanctions')
    .select('id, kind, reason, created_at, ends_at, seen_at, revoked_at')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (error) {
    return { ban: null, warnings: [] };
  }
  const now = Date.now();
  const activeBan = (data ?? []).find(
    (row) => row.kind === 'ban' && (!row.ends_at || new Date(row.ends_at).getTime() > now)
  );
  return {
    ban: activeBan ? { reason: activeBan.reason, endsAt: activeBan.ends_at } : null,
    warnings: (data ?? [])
      .filter((row) => row.kind === 'warning' && !row.seen_at)
      .map((row) => ({ id: row.id, reason: row.reason, createdAt: row.created_at })),
  };
}

export async function acknowledgeWarning(id: string) {
  await supabase.rpc('acknowledge_warning', { sanction_id: id });
}

export type ModerationReport = {
  reportId: string;
  createdAt: string;
  status: 'open' | 'dismissed' | 'actioned';
  reason: ReportReason;
  details: string | null;
  contentType: ReportContentType;
  contentId: string | null;
  reporterId: string;
  reporterName: string;
  targetUserId: string;
  targetName: string;
  previewText: string | null;
  previewUrl: string | null;
  contentHidden: boolean;
  reportsOnContent: number;
  reportsOnPlayer: number;
  playerBanned: boolean;
};

export async function getModerationQueue(includeClosed = false): Promise<ModerationReport[]> {
  const { data, error } = await supabase.rpc('get_moderation_queue', { include_closed: includeClosed });
  if (error) {
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    reportId: row.report_id as string,
    createdAt: row.created_at as string,
    status: row.status as ModerationReport['status'],
    reason: row.reason as ReportReason,
    details: (row.details as string | null) ?? null,
    contentType: row.content_type as ReportContentType,
    contentId: (row.content_id as string | null) ?? null,
    reporterId: row.reporter_id as string,
    reporterName: row.reporter_name as string,
    targetUserId: row.target_user_id as string,
    targetName: row.target_name as string,
    previewText: (row.preview_text as string | null) ?? null,
    previewUrl: (row.preview_url as string | null) ?? null,
    contentHidden: Boolean(row.content_hidden),
    reportsOnContent: Number(row.reports_on_content ?? 0),
    reportsOnPlayer: Number(row.reports_on_player ?? 0),
    playerBanned: Boolean(row.player_banned),
  }));
}

export async function resolveReport(reportId: string, decision: 'dismiss' | 'remove') {
  const { error } = await supabase.rpc('resolve_report', { report: reportId, decision });
  if (error) {
    throw error;
  }
}

export type Penalty = 'warning' | 'ban_24h' | 'ban_7d' | 'ban_forever';

export async function punishPlayer(playerId: string, penalty: Penalty, reason: string, reportId?: string) {
  const { error } = await supabase.rpc('punish_player', {
    player: playerId,
    penalty,
    penalty_reason: reason,
    report: reportId ?? null,
  });
  if (error) {
    throw error;
  }
}

export async function liftSanction(sanctionId: string) {
  const { error } = await supabase.rpc('lift_sanction', { sanction: sanctionId });
  if (error) {
    throw error;
  }
}

export type ActivityItem = {
  id: number;
  createdAt: string;
  userId: string | null;
  nickname: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetName: string | null;
  details: Record<string, unknown>;
};

export async function getActivity(playerId?: string | null): Promise<ActivityItem[]> {
  const { data, error } = await supabase.rpc('get_activity', { player: playerId ?? null, max_rows: 200 });
  if (error) {
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: Number(row.id),
    createdAt: row.created_at as string,
    userId: (row.user_id as string | null) ?? null,
    nickname: (row.nickname as string | null) ?? null,
    action: row.action as string,
    targetType: (row.target_type as string | null) ?? null,
    targetId: (row.target_id as string | null) ?? null,
    targetName: (row.target_name as string | null) ?? null,
    details: (row.details as Record<string, unknown>) ?? {},
  }));
}

export type Sanction = {
  id: string;
  userId: string;
  nickname: string;
  kind: 'warning' | 'ban';
  reason: string;
  createdAt: string;
  endsAt: string | null;
  needsReview: boolean;
  automatic: boolean;
  moderatorName: string | null;
  active: boolean;
};

/** Sanctions of one player, or all active bans when playerId is empty. */
export async function getPlayerSanctions(playerId?: string | null): Promise<Sanction[]> {
  const { data, error } = await supabase.rpc('get_player_sanctions', { player: playerId ?? null });
  if (error) {
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    nickname: row.nickname as string,
    kind: row.kind as Sanction['kind'],
    reason: row.reason as string,
    createdAt: row.created_at as string,
    endsAt: (row.ends_at as string | null) ?? null,
    needsReview: Boolean(row.needs_review),
    automatic: Boolean(row.automatic),
    moderatorName: (row.moderator_name as string | null) ?? null,
    active: Boolean(row.active),
  }));
}
