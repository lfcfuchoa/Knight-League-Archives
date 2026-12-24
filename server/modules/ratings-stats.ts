import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, isKnightLeagueGameSource, nullableText } from '../lib/validators.ts';

const CreateRatingDefSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  modality_id: nullableText(80),
  scope: z.enum(['ATHLETE', 'TEAM']),
  scale_min: z.number().nullable().optional(),
  scale_max: z.number().nullable().optional(),
  formula_status: z.enum(['PENDING_DEFINITION', 'DRAFT', 'APPROVED']).optional(),
  rule_version_id: nullableText(80),
  description: nullableText(600),
});

const CreateRatingSnapshotSchema = z.object({
  definition_id: z.string().trim().min(1),
  entity_type: z.enum(['ATHLETE', 'TEAM']),
  entity_id: z.string().trim().min(1),
  season_id: nullableText(80),
  modality_id: nullableText(80),
  value: z.number().nullable().optional(),
  confidence_note: nullableText(300),
  source: z.enum(['OFFICIAL_CALCULATION', 'MANUAL_APPROVED']).optional(),
});

const CreateStatDefSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  modality_id: z.string().trim().min(1),
  entity_scope: z.enum(['ATHLETE', 'TEAM', 'MATCH_PARTICIPANT']),
  unit: z.string().trim().min(1).max(30),
  data_type: z.enum(['INTEGER', 'DECIMAL', 'DURATION_MS', 'PERCENTAGE', 'TEXT']).optional(),
  aggregation_type: z.enum(['SUM', 'AVG', 'MAX', 'MIN', 'LAST', 'NONE']).optional(),
  status: z.enum(['PENDING_DEFINITION', 'ACTIVE', 'DEPRECATED']).optional(),
  description: nullableText(600),
});

const CreateStatRecordSchema = z.object({
  metric_definition_id: z.string().trim().min(1),
  match_id: nullableText(80),
  season_id: nullableText(80),
  entity_type: z.enum(['ATHLETE', 'TEAM']),
  entity_id: z.string().trim().min(1),
  value_numeric: z.number().nullable().optional(),
  value_text: nullableText(120),
  data_source: z.enum(['OFFICIAL_MANUAL', 'OFFICIAL_IMPORT']).optional(),
});

export function createRatingsStatsRouter(db: KnightDb): Router {
  const router = Router();

  // Ratings definitions
  router.get(
    '/ratings/definitions',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT rd.*, m.code AS modality_code, m.name AS modality_name,
            (SELECT COUNT(*) FROM rating_snapshots rs WHERE rs.definition_id = rd.id) AS snapshots_count
           FROM rating_definitions rd
           LEFT JOIN modalities m ON m.id = rd.modality_id
           ORDER BY rd.created_at DESC`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.post(
    '/ratings/definitions',
    asyncHandler((req, res) => {
      const body = CreateRatingDefSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        if (
          body.scale_min !== null &&
          body.scale_min !== undefined &&
          body.scale_max !== null &&
          body.scale_max !== undefined &&
          body.scale_min >= body.scale_max
        ) {
          throw new ApiError(422, 'INVALID_SCALE', 'scale_min deve ser menor que scale_max.');
        }

        let canonicalModalityId: string | null = null;
        if (body.modality_id) {
          const mod = db
            .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
            .get(body.modality_id, body.modality_id) as { id: string } | undefined;
          if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
          canonicalModalityId = mod.id;
        }

        let canonicalRuleVersionId: string | null = null;
        if (body.rule_version_id) {
          const rule = db
            .prepare('SELECT id FROM rule_versions WHERE id = ? OR code = ?')
            .get(body.rule_version_id, body.rule_version_id) as { id: string } | undefined;
          if (!rule) throw new ApiError(404, 'RULE_VERSION_NOT_FOUND', 'Versao de regras nao encontrada.');
          canonicalRuleVersionId = rule.id;
        }

        const id = createId('rdef');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO rating_definitions (
            id, code, name, modality_id, scope, scale_min, scale_max, formula_status,
            rule_version_id, description, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.code.toUpperCase(),
          body.name,
          canonicalModalityId,
          body.scope,
          body.scale_min ?? null,
          body.scale_max ?? null,
          body.formula_status ?? 'PENDING_DEFINITION',
          canonicalRuleVersionId,
          body.description ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM rating_definitions WHERE id = ?').get(id);
        recordAuditLog(db, {
          entityType: 'rating_definition',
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

  router.get(
    '/ratings/snapshots',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT rs.*, rd.code AS definition_code, rd.name AS definition_name, rd.scope
           FROM rating_snapshots rs
           JOIN rating_definitions rd ON rd.id = rs.definition_id
           ORDER BY rs.recorded_at DESC
           LIMIT 200`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.post(
    '/ratings/snapshots',
    asyncHandler((req, res) => {
      const gameCheck = isKnightLeagueGameSource(req, req.body as Record<string, unknown>);
      if (gameCheck.blocked) {
        recordAuditLog(db, {
          entityType: 'rating_snapshot',
          entityId: 'CREATE_ATTEMPT',
          action: 'BLOCKED_GAME_WRITE',
          after: { rejectedSource: gameCheck.detectedValue },
          actor: getActor(req),
          source: 'KNIGHT_LEAGUE_GAME_GUARD',
        });
        throw new ApiError(403, 'GAME_SOURCE_BLOCKED', 'Ratings oficiais nao podem ser gravados pelo Knight League Game.');
      }

      const body = CreateRatingSnapshotSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const def = db.prepare('SELECT * FROM rating_definitions WHERE id = ?').get(body.definition_id) as
          | { id: string; scope: string; scale_min: number | null; scale_max: number | null }
          | undefined;
        if (!def) throw new ApiError(404, 'RATING_DEFINITION_NOT_FOUND', 'Definicao de rating nao encontrada.');
        if (def.scope !== body.entity_type) {
          throw new ApiError(422, 'RATING_SCOPE_MISMATCH', `Esta definicao de rating aceita apenas ${def.scope}.`);
        }

        if (body.value !== null && body.value !== undefined) {
          if (def.scale_min !== null && body.value < def.scale_min) {
            throw new ApiError(422, 'RATING_OUT_OF_RANGE', `Valor abaixo do minimo permitido (${def.scale_min}).`);
          }
          if (def.scale_max !== null && body.value > def.scale_max) {
            throw new ApiError(422, 'RATING_OUT_OF_RANGE', `Valor acima do maximo permitido (${def.scale_max}).`);
          }
        }

        let canonicalSeasonId: string | null = null;
        if (body.season_id) {
          const season = db
            .prepare('SELECT id FROM seasons WHERE id = ? OR code = ?')
            .get(body.season_id, body.season_id) as { id: string } | undefined;
          if (!season) throw new ApiError(404, 'SEASON_NOT_FOUND', 'Temporada nao encontrada.');
          canonicalSeasonId = season.id;
        }

        let canonicalModalityId: string | null = null;
        if (body.modality_id) {
          const mod = db
            .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
            .get(body.modality_id, body.modality_id) as { id: string } | undefined;
          if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
          canonicalModalityId = mod.id;
        }

        const id = createId('rsnp');
        db.prepare(
          `INSERT INTO rating_snapshots (
            id, definition_id, entity_type, entity_id, season_id, modality_id,
            value, confidence_note, source, recorded_by, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          def.id,
          body.entity_type,
          body.entity_id,
          canonicalSeasonId,
          canonicalModalityId,
          body.value ?? null,
          body.confidence_note ?? null,
          body.source ?? 'MANUAL_APPROVED',
          actor,
          nowIso()
        );

        const row = db.prepare('SELECT * FROM rating_snapshots WHERE id = ?').get(id);
        recordAuditLog(db, {
          entityType: 'rating_snapshot',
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

  // Statistics metric definitions
  router.get(
    '/stats/definitions',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT sd.*, m.code AS modality_code, m.name AS modality_name,
            (SELECT COUNT(*) FROM stat_records sr WHERE sr.metric_definition_id = sd.id) AS records_count
           FROM stat_metric_definitions sd
           JOIN modalities m ON m.id = sd.modality_id
           ORDER BY m.display_order ASC, sd.code ASC`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.post(
    '/stats/definitions',
    asyncHandler((req, res) => {
      const body = CreateStatDefSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const mod = db
          .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
          .get(body.modality_id, body.modality_id) as { id: string } | undefined;
        if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');

        const id = createId('sdef');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO stat_metric_definitions (
            id, code, name, modality_id, entity_scope, unit, data_type,
            aggregation_type, status, description, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.code.toUpperCase(),
          body.name,
          mod.id,
          body.entity_scope,
          body.unit,
          body.data_type ?? 'INTEGER',
          body.aggregation_type ?? 'SUM',
          body.status ?? 'PENDING_DEFINITION',
          body.description ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM stat_metric_definitions WHERE id = ?').get(id);
        recordAuditLog(db, {
          entityType: 'stat_metric_definition',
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

  router.get(
    '/stats/records',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT sr.*, sd.code AS metric_code, sd.name AS metric_name, sd.unit
           FROM stat_records sr
           JOIN stat_metric_definitions sd ON sd.id = sr.metric_definition_id
           ORDER BY sr.recorded_at DESC
           LIMIT 200`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.post(
    '/stats/records',
    asyncHandler((req, res) => {
      const gameCheck = isKnightLeagueGameSource(req, req.body as Record<string, unknown>);
      if (gameCheck.blocked) {
        recordAuditLog(db, {
          entityType: 'stat_record',
          entityId: 'CREATE_ATTEMPT',
          action: 'BLOCKED_GAME_WRITE',
          after: { rejectedSource: gameCheck.detectedValue },
          actor: getActor(req),
          source: 'KNIGHT_LEAGUE_GAME_GUARD',
        });
        throw new ApiError(403, 'GAME_SOURCE_BLOCKED', 'Estatisticas oficiais nao podem ser gravadas pelo Knight League Game.');
      }

      const body = CreateStatRecordSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const def = db.prepare('SELECT id FROM stat_metric_definitions WHERE id = ?').get(body.metric_definition_id);
        if (!def) throw new ApiError(404, 'STAT_DEFINITION_NOT_FOUND', 'Definicao de estatistica nao encontrada.');

        if (body.value_numeric === undefined && body.value_text === undefined) {
          throw new ApiError(422, 'STAT_VALUE_REQUIRED', 'Informe value_numeric ou value_text.');
        }

        let canonicalMatchId: string | null = null;
        if (body.match_id) {
          const match = db
            .prepare('SELECT id FROM matches WHERE id = ? OR match_code = ?')
            .get(body.match_id, body.match_id) as { id: string } | undefined;
          if (!match) throw new ApiError(404, 'MATCH_NOT_FOUND', 'Partida nao encontrada.');
          canonicalMatchId = match.id;
        }

        let canonicalSeasonId: string | null = null;
        if (body.season_id) {
          const season = db
            .prepare('SELECT id FROM seasons WHERE id = ? OR code = ?')
            .get(body.season_id, body.season_id) as { id: string } | undefined;
          if (!season) throw new ApiError(404, 'SEASON_NOT_FOUND', 'Temporada nao encontrada.');
          canonicalSeasonId = season.id;
        }

        const id = createId('srec');
        db.prepare(
          `INSERT INTO stat_records (
            id, metric_definition_id, match_id, season_id, entity_type, entity_id,
            value_numeric, value_text, data_source, recorded_by, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.metric_definition_id,
          canonicalMatchId,
          canonicalSeasonId,
          body.entity_type,
          body.entity_id,
          body.value_numeric ?? null,
          body.value_text ?? null,
          body.data_source ?? 'OFFICIAL_MANUAL',
          actor,
          nowIso()
        );

        const row = db.prepare('SELECT * FROM stat_records WHERE id = ?').get(id);
        recordAuditLog(db, {
          entityType: 'stat_record',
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
