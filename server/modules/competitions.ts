import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import {
  CompetitionFormatEnum,
  getActor,
  nullableText,
  optionalDate,
  StageTypeEnum,
} from '../lib/validators.ts';

const CreateCompetitionSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(140),
  modality_id: z.string().trim().min(1),
  season_id: z.string().trim().min(1),
  rule_version_id: nullableText(80),
  format_type: CompetitionFormatEnum.optional(),
  status: z
    .enum(['DRAFT', 'PENDING_REGULATION', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
    .optional(),
  description: nullableText(800),
  start_date: optionalDate,
  end_date: optionalDate,
});

// code, modality_id e season_id sao imutaveis apos a criacao para preservar referencias historicas e consistencia com partidas.
const UpdateCompetitionSchema = z
  .object({
    name: z.string().trim().min(2).max(140).optional(),
    rule_version_id: nullableText(80),
    format_type: CompetitionFormatEnum.optional(),
    status: z
      .enum(['DRAFT', 'PENDING_REGULATION', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
      .optional(),
    description: nullableText(800),
    start_date: optionalDate,
    end_date: optionalDate,
  })
  .strict();

const CreateStageSchema = z.object({
  stage_order: z.number().int().min(1).max(30),
  name: z.string().trim().min(2).max(120),
  stage_type: StageTypeEnum.optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
  rules_notes: nullableText(600),
});

const CreateGroupSchema = z.object({
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(80),
  max_teams: z.number().int().min(2).max(64).nullable().optional(),
  standings_rule: z.record(z.string(), z.unknown()).nullable().optional(),
});

const AddGroupTeamSchema = z.object({
  team_id: z.string().trim().min(1),
  seed: z.number().int().min(1).max(128).nullable().optional(),
});

export function createCompetitionsRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const clauses: string[] = [];
      const params: string[] = [];

      if (typeof req.query.modality_id === 'string' && req.query.modality_id) {
        clauses.push('c.modality_id = ?');
        params.push(req.query.modality_id);
      }
      if (typeof req.query.season_id === 'string' && req.query.season_id) {
        clauses.push('c.season_id = ?');
        params.push(req.query.season_id);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT c.*,
            m.code AS modality_code, m.name AS modality_name, m.match_format_type AS modality_match_format,
            s.code AS season_code, s.name AS season_name, s.year AS season_year,
            rv.version_tag AS rule_version_tag,
            (SELECT COUNT(*) FROM competition_stages st WHERE st.competition_id = c.id) AS stages_count,
            (SELECT COUNT(*) FROM matches mt WHERE mt.competition_id = c.id) AS matches_count
           FROM competitions c
           JOIN modalities m ON m.id = c.modality_id
           JOIN seasons s ON s.id = c.season_id
           LEFT JOIN rule_versions rv ON rv.id = c.rule_version_id
           ${where}
           ORDER BY c.created_at DESC`
        )
        .all(...params);

      res.json({ data: rows, total: rows.length });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const comp = db
        .prepare(
          `SELECT c.*,
            m.code AS modality_code, m.name AS modality_name, m.match_format_type,
            s.code AS season_code, s.name AS season_name, s.year AS season_year
           FROM competitions c
           JOIN modalities m ON m.id = c.modality_id
           JOIN seasons s ON s.id = c.season_id
           WHERE c.id = ? OR c.code = ?`
        )
        .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;

      if (!comp) throw new ApiError(404, 'COMPETITION_NOT_FOUND', 'Competicao nao encontrada.');

      const stages = db
        .prepare('SELECT * FROM competition_stages WHERE competition_id = ? ORDER BY stage_order ASC')
        .all(comp.id as string) as Array<Record<string, unknown>>;

      const stagesWithGroups = stages.map((stage) => {
        const groups = db
          .prepare('SELECT * FROM competition_groups WHERE stage_id = ? ORDER BY code ASC')
          .all(stage.id as string) as Array<Record<string, unknown>>;

        const groupsWithTeams = groups.map((group) => {
          const teams = db
            .prepare(
              `SELECT gt.*, t.code AS team_code, t.name AS team_name, t.short_name
               FROM group_teams gt
               JOIN teams t ON t.id = gt.team_id
               WHERE gt.group_id = ?
               ORDER BY COALESCE(gt.seed, 999) ASC, t.code ASC`
            )
            .all(group.id as string);
          return {
            ...group,
            standings_rule: parseJsonSafe(group.standings_rule_json as string | null),
            teams,
          };
        });

        return { ...stage, groups: groupsWithTeams };
      });

      const matches = db
        .prepare(
          `SELECT mt.*, st.name AS stage_name, g.name AS group_name
           FROM matches mt
           JOIN competition_stages st ON st.id = mt.stage_id
           LEFT JOIN competition_groups g ON g.id = mt.group_id
           WHERE mt.competition_id = ?
           ORDER BY COALESCE(mt.scheduled_at, mt.created_at) ASC`
        )
        .all(comp.id as string) as Array<Record<string, unknown>>;

      res.json({
        data: {
          ...comp,
          stages: stagesWithGroups,
          matches: matches.map((m) => ({
            ...m,
            is_official: Boolean(m.is_official),
            result_payload: parseJsonSafe(m.result_payload_json as string | null),
          })),
        },
      });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateCompetitionSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const mod = db
          .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
          .get(body.modality_id, body.modality_id) as { id: string } | undefined;
        if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');

        const season = db
          .prepare('SELECT id FROM seasons WHERE id = ? OR code = ?')
          .get(body.season_id, body.season_id) as { id: string } | undefined;
        if (!season) throw new ApiError(404, 'SEASON_NOT_FOUND', 'Temporada nao encontrada.');

        if (body.rule_version_id) {
          const rv = db.prepare('SELECT id FROM rule_versions WHERE id = ?').get(body.rule_version_id);
          if (!rv) throw new ApiError(404, 'RULE_VERSION_NOT_FOUND', 'Versao de regras nao encontrada.');
        }

        const id = createId('cmp');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO competitions (
            id, code, name, modality_id, season_id, rule_version_id, format_type,
            status, data_origin, description, start_date, end_date, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OFFICIAL_REGISTRY', ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.code.toUpperCase(),
          body.name,
          mod.id,
          season.id,
          body.rule_version_id ?? null,
          body.format_type ?? 'PENDING_REGULATION',
          body.status ?? 'PENDING_REGULATION',
          body.description ?? null,
          body.start_date ?? null,
          body.end_date ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM competitions WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'competition',
          entityId: id,
          action: 'CREATE',
          after: row,
          actor,
        });
        return row;
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdateCompetitionSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM competitions WHERE id = ? OR code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) throw new ApiError(404, 'COMPETITION_NOT_FOUND', 'Competicao nao encontrada.');

        if (body.rule_version_id) {
          const rv = db.prepare('SELECT id FROM rule_versions WHERE id = ?').get(body.rule_version_id);
          if (!rv) throw new ApiError(404, 'RULE_VERSION_NOT_FOUND', 'Versao de regras nao encontrada.');
        }

        db.prepare(
          `UPDATE competitions
           SET name = ?, rule_version_id = ?, format_type = ?, status = ?,
               description = ?, start_date = ?, end_date = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.name ?? (current.name as string),
          body.rule_version_id !== undefined ? body.rule_version_id : (current.rule_version_id as string | null),
          body.format_type ?? (current.format_type as string),
          body.status ?? (current.status as string),
          body.description !== undefined ? body.description : (current.description as string | null),
          body.start_date !== undefined ? body.start_date : (current.start_date as string | null),
          body.end_date !== undefined ? body.end_date : (current.end_date as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM competitions WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'competition',
          entityId: current.id as string,
          action: 'UPDATE',
          before: current,
          after,
          actor,
        });
        return after;
      });

      res.json({ data: updated });
    })
  );

  // Stages
  router.post(
    '/:id/stages',
    asyncHandler((req, res) => {
      const body = CreateStageSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const comp = db
          .prepare('SELECT id FROM competitions WHERE id = ? OR code = ?')
          .get(req.params.id, req.params.id) as { id: string } | undefined;
        if (!comp) throw new ApiError(404, 'COMPETITION_NOT_FOUND', 'Competicao nao encontrada.');

        const id = createId('stg');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO competition_stages (
            id, competition_id, stage_order, name, stage_type, status, rules_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          comp.id,
          body.stage_order,
          body.name,
          body.stage_type ?? 'CUSTOM_PENDING',
          body.status ?? 'PLANNED',
          body.rules_notes ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM competition_stages WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'competition_stage',
          entityId: id,
          action: 'CREATE',
          after: row,
          actor,
        });
        return row;
      });

      res.status(201).json({ data: created });
    })
  );

  // Groups
  router.post(
    '/stages/:stageId/groups',
    asyncHandler((req, res) => {
      const body = CreateGroupSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const stage = db.prepare('SELECT id FROM competition_stages WHERE id = ?').get(req.params.stageId) as
          | { id: string }
          | undefined;
        if (!stage) throw new ApiError(404, 'STAGE_NOT_FOUND', 'Fase nao encontrada.');

        const id = createId('grp');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO competition_groups (id, stage_id, code, name, max_teams, standings_rule_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          stage.id,
          body.code.toUpperCase(),
          body.name,
          body.max_teams ?? null,
          body.standings_rule ? JSON.stringify(body.standings_rule) : null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM competition_groups WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'competition_group',
          entityId: id,
          action: 'CREATE',
          after: row,
          actor,
        });
        return {
          ...row,
          standings_rule: parseJsonSafe(row.standings_rule_json as string | null),
        };
      });

      res.status(201).json({ data: created });
    })
  );

  // Assign team to group
  router.post(
    '/groups/:groupId/teams',
    asyncHandler((req, res) => {
      const body = AddGroupTeamSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const group = db
          .prepare('SELECT id, max_teams FROM competition_groups WHERE id = ?')
          .get(req.params.groupId) as { id: string; max_teams: number | null } | undefined;
        if (!group) throw new ApiError(404, 'GROUP_NOT_FOUND', 'Grupo nao encontrado.');

        const team = db
          .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
          .get(body.team_id, body.team_id) as { id: string } | undefined;
        if (!team) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');

        if (group.max_teams !== null) {
          const count = (
            db.prepare('SELECT COUNT(*) AS c FROM group_teams WHERE group_id = ?').get(group.id) as { c: number }
          ).c;
          if (count >= group.max_teams) {
            throw new ApiError(422, 'GROUP_FULL', `Grupo atingiu o limite de ${group.max_teams} equipes.`);
          }
        }

        const id = createId('gt');
        db.prepare('INSERT INTO group_teams (id, group_id, team_id, seed, created_at) VALUES (?, ?, ?, ?, ?)').run(
          id,
          group.id,
          team.id,
          body.seed ?? null,
          nowIso()
        );

        const row = db.prepare('SELECT * FROM group_teams WHERE id = ?').get(id);
        recordAuditLog(db, {
          entityType: 'group_team',
          entityId: id,
          action: 'CREATE',
          after: row,
          actor,
        });
        return row;
      });

      res.status(201).json({ data: created });
    })
  );

  return router;
}
