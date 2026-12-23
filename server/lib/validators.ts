import type { Request } from 'express';
import { z } from 'zod';

export const MatchFormatEnum = z.enum([
  'CUSTOM_PENDING',
  'TIME_BASED_GOALS',
  'SETS_BASED',
  'POINTS_RANKING',
  'ROUNDS_BASED',
  'MULTI_HEAT',
  'HEAD_TO_HEAD_BOARD',
  'OBJECTIVE_BASED',
]);

export const RegulationStatusEnum = z.enum([
  'PENDING',
  'DRAFT',
  'UNDER_REVIEW',
  'APPROVED',
  'LOCKED',
]);

export const RuleVersionStatusEnum = z.enum([
  'PENDING',
  'DRAFT',
  'UNDER_REVIEW',
  'ACTIVE',
  'SUPERSEDED',
  'ARCHIVED',
]);

export const TeamStatusEnum = z.enum(['ACTIVE', 'PENDING_SETUP', 'SUSPENDED', 'INACTIVE']);

export const AthleteStatusEnum = z.enum([
  'FREE_AGENT',
  'CONTRACTED',
  'DRAFT_PROSPECT',
  'INACTIVE',
  'RETIRED',
]);

export const SquadRoleEnum = z.enum([
  'STARTER',
  'RESERVE',
  'CAPTAIN',
  'WILDCARD',
  'DEVELOPMENT',
  'UNASSIGNED',
]);

export const CompetitionFormatEnum = z.enum([
  'PENDING_REGULATION',
  'LEAGUE',
  'GROUPS_AND_KNOCKOUT',
  'KNOCKOUT',
  'SWISS',
  'CIRCUIT',
  'CUSTOM_MULTI_STAGE',
]);

export const StageTypeEnum = z.enum([
  'GROUP_STAGE',
  'LEAGUE_PHASE',
  'KNOCKOUT',
  'SWISS',
  'PLAY_IN',
  'FINAL',
  'HEAT_SERIES',
  'CUSTOM_PENDING',
]);

export const MatchStatusEnum = z.enum([
  'SCHEDULED',
  'LIVE',
  'COMPLETED',
  'POSTPONED',
  'CANCELLED',
  'AWARDED',
]);

export const nullableText = (max = 500) =>
  z.string().trim().max(max).nullable().optional();

export const optionalDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/, 'Use formato ISO-8601 (AAAA-MM-DD)')
  .nullable()
  .optional();

/**
 * Checks if an incoming official match/result mutation originates from Knight League Game.
 * Official results must never be overwritten automatically by the game simulation layer.
 */
export function isKnightLeagueGameSource(req: Request, body?: Record<string, unknown>): {
  blocked: boolean;
  detectedValue: string | null;
} {
  const candidates = [
    req.header('x-source-system'),
    req.header('x-origin-system'),
    typeof body?.data_source === 'string' ? body.data_source : undefined,
    typeof body?.source === 'string' ? body.source : undefined,
    typeof body?.origin === 'string' ? body.origin : undefined,
    typeof body?.source_system === 'string' ? body.source_system : undefined,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const normalized = raw.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    if (
      normalized.includes('KNIGHT_LEAGUE_GAME') ||
      normalized.includes('GAME_ENGINE') ||
      normalized.includes('GAME_SIMULATION') ||
      normalized === 'GAME_SANDBOX' ||
      normalized === 'KL_GAME' ||
      normalized === 'GAME'
    ) {
      return { blocked: true, detectedValue: raw };
    }
  }
  return { blocked: false, detectedValue: null };
}

export function getActor(req: Request): string {
  const header = req.header('x-actor');
  if (header && header.trim().length > 0 && header.trim().length <= 80) {
    return header.trim();
  }
  return 'api_client';
}
