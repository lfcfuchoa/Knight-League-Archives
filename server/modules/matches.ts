import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import {
  getActor,
  isKnightLeagueGameSource,
  MatchFormatEnum,
  MatchStatusEnum,
  nullableText,
  optionalDate,
} from '../lib/validators.ts';

const ParticipantInputSchema = z.object({
  team_id: nullableText(80),
  athlete_id: nullableText(80),
  side_label: z.string().trim().min(1).max(60),
  score_summary: z.record(z.string(), z.unknown()).nullable().optional(),
  placement: z.number().int().min(1).max(200).nullable().optional(),
  is_winner: z.boolean().nullable().optional(),
});

const CreateMatchSchema = z.object({
  match_code: z.string().trim().min(2).max(40).optional(),
  competition_id: z.string().trim().min(1),
  stage_id: z.string().trim().min(1),
  group_id: nullableText(80),
  modality_id: z.string().trim().min(1).optional(),
  rule_version_id: nullableText(80),
  round_label: nullableText(60),
  venue: nullableText(120),
  scheduled_at: optionalDate,
  match_format_type: MatchFormatEnum.optional(),
  notes: nullableText(600),
  participants: z.array(ParticipantInputSchema).max(64).optional(),
});

const RecordOfficialResultSchema = z.object({
  status: z.enum(['COMPLETED', 'AWARDED']).optional(),
  result_payload: z.record(z.string(), z.unknown()),
  official_winner_team_id: nullableText(80),
  data_source: z.enum(['OFFICIAL_MANUAL', 'OFFICIAL_IMPORT']).optional(),
  notes: nullableText(600),
  participants_updates: z
    .array(
      z.object({
        participant_id: z.string().trim().min(1),
        score_summary: z.record(z.string(), z.unknown()).nullable().optional(),
        placement: z.number().int().min(1).max(200).nullable().optional(),
        is_winner: z.boolean().nullable().optional(),
      })
    )
    .optional(),
});

function formatMatch(row: Record<string, unknown>) {
  return {
    ...row,
    is_official: Boolean(row.is_official),
    result_payload: parseJsonSafe(row.result_payload_json as string | null),
  };
}

export function createMatchesRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const clauses: string[] = [];
      const params: string[] = [];

      if (typeof req.query.competition_id === 'string' && req.query.competition_id) {
        clauses.push('mt.competition_id = ?');
        params.push(req.query.competition_id);
      }
      if (typeof req.query.modality_id === 'string' && req.query.modality_id) {
        clauses.push('mt.modality_id = ?');
        params.push(req.query.modality_id);
      }
      if (typeof req.query.status === 'string' && req.query.status) {
        clauses.push('mt.status = ?');
        params.push(req.query.status);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT mt.*,
            c.code AS competition_code, c.name AS competition_name,
            st.name AS stage_name,
            g.name AS group_name,
            m.code AS modality_code, m.name AS modality_name
           FROM matches mt
           JOIN competitions c ON c.id = mt.competition_id
           JOIN competition_stages st ON st.id = mt.stage_id
           LEFT JOIN competition_groups g ON g.id = mt.group_id
           JOIN modalities m ON m.id = mt.modality_id
           ${where}
           ORDER BY COALESCE(mt.scheduled_at, mt.created_at) DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const enriched = rows.map((row) => {
        const participants = db
          .prepare(
            `SELECT mp.*, t.code AS team_code, t.name AS team_name, t.short_name AS team_short,
                    p.display_name AS athlete_name
             FROM match_participants mp
             LEFT JOIN teams t ON t.id = mp.team_id
             LEFT JOIN athletes a ON a.id = mp.athlete_id
             LEFT JOIN people p ON p.id = a.person_id
             WHERE mp.match_id = ?
             ORDER BY COALESCE(mp.placement, 999) ASC, mp.side_label ASC`
          )
          .all(row.id as string) as Array<Record<string, unknown>>;

        return {
          ...formatMatch(row),
          participants: participants.map((pt) => ({
            ...pt,
            is_winner: pt.is_winner === null ? null : Boolean(pt.is_winner),
            score_summary: parseJsonSafe(pt.score_summary_json as string | null),
          })),
        };
      });

      res.json({ data: enriched, total: enriched.length });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      // Explicit barrier: block automated creation from Knight League Game into official matches
      const gameCheck = isKnightLeagueGameSource(req, req.body as Record<string, unknown>);
      if (gameCheck.blocked) {
        recordAuditLog(db, {
          entityType: 'match',
          entityId: 'CREATE_ATTEMPT',
          action: 'BLOCKED_GAME_WRITE',
          after: { rejectedSource: gameCheck.detectedValue, endpoint: 'POST /api/v1/matches' },
          actor: getActor(req),
          source: 'KNIGHT_LEAGUE_GAME_GUARD',
          reason: 'Tentativa bloqueada de criar partida oficial a partir do Knight League Game.',
        });
        throw new ApiError(
          403,
          'GAME_SOURCE_BLOCKED',
          'Resultados e eventos do Knight League Game nao podem gravar automaticamente na base oficial. Use /api/v1/game-isolation/records.'
        );
      }

      const body = CreateMatchSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const comp = db
          .prepare('SELECT id, modality_id, rule_version_id FROM competitions WHERE id = ? OR code = ?')
          .get(body.competition_id, body.competition_id) as
          | { id: string; modality_id: string; rule_version_id: string | null }
          | undefined;
        if (!comp) throw new ApiError(404, 'COMPETITION_NOT_FOUND', 'Competicao nao encontrada.');

        const stage = db
          .prepare('SELECT id, competition_id FROM competition_stages WHERE id = ?')
          .get(body.stage_id) as { id: string; competition_id: string } | undefined;
        if (!stage || stage.competition_id !== comp.id) {
          throw new ApiError(422, 'STAGE_COMPETITION_MISMATCH', 'A fase informada nao pertence a esta competicao.');
        }

        if (body.group_id) {
          const group = db
            .prepare('SELECT id, stage_id FROM competition_groups WHERE id = ?')
            .get(body.group_id) as { id: string; stage_id: string } | undefined;
          if (!group || group.stage_id !== stage.id) {
            throw new ApiError(422, 'GROUP_STAGE_MISMATCH', 'O grupo informado nao pertence a esta fase.');
          }
        }

        const modalityId = body.modality_id ?? comp.modality_id;
        const modality = db
          .prepare('SELECT id, match_format_type FROM modalities WHERE id = ? OR code = ?')
          .get(modalityId, modalityId) as { id: string; match_format_type: string } | undefined;
        if (!modality) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');

        const id = createId('mat');
        const code = (body.match_code ?? `MAT-${Date.now().toString(36).toUpperCase()}-${id.slice(-4).toUpperCase()}`).toUpperCase();
        const ts = nowIso();

        db.prepare(
          `INSERT INTO matches (
            id, match_code, competition_id, stage_id, group_id, modality_id, rule_version_id,
            round_label, venue, scheduled_at, status, match_format_type,
            result_payload_json, official_winner_team_id, data_source, is_official, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?, NULL, NULL, 'OFFICIAL_MANUAL', 1, ?, ?, ?)`
        ).run(
          id,
          code,
          comp.id,
          stage.id,
          body.group_id ?? null,
          modality.id,
          body.rule_version_id ?? comp.rule_version_id ?? null,
          body.round_label ?? null,
          body.venue ?? null,
          body.scheduled_at ?? null,
          body.match_format_type ?? modality.match_format_type,
          body.notes ?? null,
          ts,
          ts
        );

        if (body.participants && body.participants.length > 0) {
          const insertParticipant = db.prepare(
            `INSERT INTO match_participants (
              id, match_id, team_id, athlete_id, side_label, score_summary_json, placement, is_winner, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          for (const p of body.participants) {
            if (!p.team_id && !p.athlete_id) {
              throw new ApiError(422, 'PARTICIPANT_INVALID', 'Cada participante precisa referenciar team_id ou athlete_id.');
            }
            insertParticipant.run(
              createId('mpt'),
              id,
              p.team_id ?? null,
              p.athlete_id ?? null,
              p.side_label,
              p.score_summary ? JSON.stringify(p.score_summary) : null,
              p.placement ?? null,
              p.is_winner === null || p.is_winner === undefined ? null : p.is_winner ? 1 : 0,
              ts
            );
          }
        }

        const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'match',
          entityId: id,
          action: 'CREATE',
          after: formatMatch(row),
          actor,
        });
        return formatMatch(row);
      });

      res.status(201).json({ data: created });
    })
  );

  // Official result recording — strictly refuses Knight League Game automated overwrites
  router.post(
    '/:id/result',
    asyncHandler((req, res) => {
      const gameCheck = isKnightLeagueGameSource(req, req.body as Record<string, unknown>);
      if (gameCheck.blocked) {
        recordAuditLog(db, {
          entityType: 'match',
          entityId: req.params.id,
          action: 'BLOCKED_GAME_WRITE',
          after: {
            rejectedSource: gameCheck.detectedValue,
            endpoint: `POST /api/v1/matches/${req.params.id}/result`,
          },
          actor: getActor(req),
          source: 'KNIGHT_LEAGUE_GAME_GUARD',
          reason: 'Bloqueio automatico: Knight League Game nao pode alterar resultados oficiais.',
        });
        throw new ApiError(
          403,
          'GAME_RESULT_OVERWRITE_FORBIDDEN',
          'Bloqueado pela governanca Knight League Core: resultados do Knight League Game nao podem alterar automaticamente resultados oficiais. Envie para /api/v1/game-isolation/records.'
        );
      }

      const body = RecordOfficialResultSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM matches WHERE id = ? OR match_code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) throw new ApiError(404, 'MATCH_NOT_FOUND', 'Partida nao encontrada.');

        if (body.official_winner_team_id) {
          const team = db
            .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
            .get(body.official_winner_team_id, body.official_winner_team_id);
          if (!team) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe vencedora nao encontrada.');
        }

        const ts = nowIso();
        db.prepare(
          `UPDATE matches
           SET status = ?, result_payload_json = ?, official_winner_team_id = ?,
               data_source = ?, notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.status ?? 'COMPLETED',
          JSON.stringify(body.result_payload),
          body.official_winner_team_id ?? null,
          body.data_source ?? 'OFFICIAL_MANUAL',
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          ts,
          current.id as string
        );

        if (body.participants_updates) {
          for (const pu of body.participants_updates) {
            db.prepare(
              `UPDATE match_participants
               SET score_summary_json = COALESCE(?, score_summary_json),
                   placement = COALESCE(?, placement),
                   is_winner = COALESCE(?, is_winner)
               WHERE id = ? AND match_id = ?`
            ).run(
              pu.score_summary ? JSON.stringify(pu.score_summary) : null,
              pu.placement ?? null,
              pu.is_winner === undefined || pu.is_winner === null ? null : pu.is_winner ? 1 : 0,
              pu.participant_id,
              current.id as string
            );
          }
        }

        const after = db.prepare('SELECT * FROM matches WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'match',
          entityId: current.id as string,
          action: 'OFFICIAL_RESULT_RECORDED',
          before: formatMatch(current),
          after: formatMatch(after),
          actor,
          source: body.data_source ?? 'OFFICIAL_MANUAL',
        });
        return formatMatch(after);
      });

      res.json({ data: updated });
    })
  );

  router.patch(
    '/:id/status',
    asyncHandler((req, res) => {
      const schema = z.object({ status: MatchStatusEnum, notes: nullableText(400) });
      const body = schema.parse(req.body);
      const actor = getActor(req);

      const gameCheck = isKnightLeagueGameSource(req, req.body as Record<string, unknown>);
      if (gameCheck.blocked) {
        recordAuditLog(db, {
          entityType: 'match',
          entityId: req.params.id,
          action: 'BLOCKED_GAME_WRITE',
          after: { rejectedSource: gameCheck.detectedValue },
          actor,
          source: 'KNIGHT_LEAGUE_GAME_GUARD',
        });
        throw new ApiError(
          403,
          'GAME_SOURCE_BLOCKED',
          'Alteracao de status oficial bloqueada para origem Knight League Game.'
        );
      }

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id) as
          | Record<string, unknown>
          | undefined;
        if (!current) throw new ApiError(404, 'MATCH_NOT_FOUND', 'Partida nao encontrada.');

        db.prepare('UPDATE matches SET status = ?, notes = ?, updated_at = ? WHERE id = ?').run(
          body.status,
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM matches WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'match',
          entityId: current.id as string,
          action: 'UPDATE',
          before: formatMatch(current),
          after: formatMatch(after),
          actor,
        });
        return formatMatch(after);
      });

      res.json({ data: updated });
    })
  );

  return router;
}
