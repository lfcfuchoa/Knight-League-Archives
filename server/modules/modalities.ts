import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso, toSlug } from '../lib/id.ts';
import { getActor, MatchFormatEnum, nullableText, RegulationStatusEnum } from '../lib/validators.ts';

const UpdateModalitySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  description: nullableText(800),
  match_format_type: MatchFormatEnum.optional(),
  match_format_schema: z.record(z.string(), z.unknown()).nullable().optional(),
  roster_min_size: z.number().int().min(0).max(200).nullable().optional(),
  roster_max_size: z.number().int().min(0).max(200).nullable().optional(),
  regulation_status: RegulationStatusEnum.optional(),
  active_rule_version_id: nullableText(80),
  is_provisional: z.boolean().optional(),
});

const CreatePositionSchema = z.object({
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(100),
  abbreviation: z.string().trim().min(1).max(12),
  slot_order: z.number().int().min(1).max(99).optional(),
  is_required: z.boolean().optional(),
  regulation_status: z.enum(['PENDING', 'DRAFT', 'APPROVED']).optional(),
  description: nullableText(400),
});

const UpdatePositionSchema = CreatePositionSchema.partial();

function formatModalityRow(row: Record<string, unknown>) {
  return {
    ...row,
    match_format_schema: parseJsonSafe(row.match_format_schema_json as string | null),
    is_provisional: Boolean(row.is_provisional),
  };
}

export function createModalitiesRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const status = typeof req.query.regulation_status === 'string' ? req.query.regulation_status : null;
      const rows = (
        status
          ? db
              .prepare(
                `SELECT m.*,
                  (SELECT COUNT(*) FROM modality_positions p WHERE p.modality_id = m.id) AS positions_count,
                  (SELECT COUNT(*) FROM rosters r WHERE r.modality_id = m.id) AS rosters_count,
                  (SELECT COUNT(*) FROM competitions c WHERE c.modality_id = m.id) AS competitions_count
                 FROM modalities m
                 WHERE m.regulation_status = ?
                 ORDER BY m.display_order ASC`
              )
              .all(status)
          : db
              .prepare(
                `SELECT m.*,
                  (SELECT COUNT(*) FROM modality_positions p WHERE p.modality_id = m.id) AS positions_count,
                  (SELECT COUNT(*) FROM rosters r WHERE r.modality_id = m.id) AS rosters_count,
                  (SELECT COUNT(*) FROM competitions c WHERE c.modality_id = m.id) AS competitions_count
                 FROM modalities m
                 ORDER BY m.display_order ASC`
              )
              .all()
      ) as Array<Record<string, unknown>>;

      res.json({ data: rows.map(formatModalityRow), total: rows.length });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const row = db
        .prepare('SELECT * FROM modalities WHERE id = ? OR code = ?')
        .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
      }
      const positions = db
        .prepare('SELECT * FROM modality_positions WHERE modality_id = ? ORDER BY slot_order ASC, name ASC')
        .all(row.id as string) as Array<Record<string, unknown>>;

      res.json({
        data: {
          ...formatModalityRow(row),
          positions: positions.map((p) => ({ ...p, is_required: Boolean(p.is_required) })),
        },
      });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdateModalitySchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM modalities WHERE id = ? OR code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
        }

        const minSize = body.roster_min_size !== undefined ? body.roster_min_size : (current.roster_min_size as number | null);
        const maxSize = body.roster_max_size !== undefined ? body.roster_max_size : (current.roster_max_size as number | null);
        if (minSize !== null && maxSize !== null && minSize > maxSize) {
          throw new ApiError(422, 'INVALID_ROSTER_BOUNDS', 'roster_min_size nao pode ser maior que roster_max_size.');
        }

        if (body.active_rule_version_id) {
          const rule = db
            .prepare('SELECT id FROM rule_versions WHERE id = ?')
            .get(body.active_rule_version_id);
          if (!rule) {
            throw new ApiError(404, 'RULE_VERSION_NOT_FOUND', 'Versao de regras informada nao existe.');
          }
        }

        const nextName = body.name ?? (current.name as string);
        const nextSlug = body.name ? toSlug(body.name) : (current.slug as string);
        const nextFormatSchema =
          body.match_format_schema !== undefined
            ? body.match_format_schema === null
              ? null
              : JSON.stringify(body.match_format_schema)
            : (current.match_format_schema_json as string | null);

        db.prepare(
          `UPDATE modalities
           SET name = ?,
               slug = ?,
               category = ?,
               description = ?,
               match_format_type = ?,
               match_format_schema_json = ?,
               roster_min_size = ?,
               roster_max_size = ?,
               regulation_status = ?,
               active_rule_version_id = ?,
               is_provisional = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(
          nextName,
          nextSlug,
          body.category ?? (current.category as string),
          body.description !== undefined ? body.description : (current.description as string | null),
          body.match_format_type ?? (current.match_format_type as string),
          nextFormatSchema,
          minSize,
          maxSize,
          body.regulation_status ?? (current.regulation_status as string),
          body.active_rule_version_id !== undefined
            ? body.active_rule_version_id
            : (current.active_rule_version_id as string | null),
          body.is_provisional !== undefined ? (body.is_provisional ? 1 : 0) : (current.is_provisional as number),
          nowIso(),
          current.id as string
        );

        const after = db
          .prepare('SELECT * FROM modalities WHERE id = ?')
          .get(current.id as string) as Record<string, unknown>;

        recordAuditLog(db, {
          entityType: 'modality',
          entityId: current.id as string,
          action: 'UPDATE',
          before: formatModalityRow(current),
          after: formatModalityRow(after),
          actor,
        });

        return formatModalityRow(after);
      });

      res.json({ data: updated });
    })
  );

  // Positions per modality
  router.get(
    '/:id/positions',
    asyncHandler((req, res) => {
      const mod = db
        .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
        .get(req.params.id, req.params.id) as { id: string } | undefined;
      if (!mod) {
        throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
      }
      const rows = db
        .prepare('SELECT * FROM modality_positions WHERE modality_id = ? ORDER BY slot_order ASC, name ASC')
        .all(mod.id) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((p) => ({ ...p, is_required: Boolean(p.is_required) })),
        total: rows.length,
      });
    })
  );

  router.post(
    '/:id/positions',
    asyncHandler((req, res) => {
      const body = CreatePositionSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const mod = db
          .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
          .get(req.params.id, req.params.id) as { id: string } | undefined;
        if (!mod) {
          throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');
        }

        const id = createId('pos');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO modality_positions (
            id, modality_id, code, name, abbreviation, slot_order, is_required,
            regulation_status, description, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          mod.id,
          body.code.toUpperCase(),
          body.name,
          body.abbreviation.toUpperCase(),
          body.slot_order ?? 1,
          body.is_required ? 1 : 0,
          body.regulation_status ?? 'PENDING',
          body.description ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM modality_positions WHERE id = ?').get(id) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'modality_position',
          entityId: id,
          action: 'CREATE',
          after: row,
          actor,
        });
        return { ...row, is_required: Boolean(row.is_required) };
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id/positions/:posId',
    asyncHandler((req, res) => {
      const body = UpdatePositionSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM modality_positions WHERE id = ? AND modality_id = ?')
          .get(req.params.posId, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'POSITION_NOT_FOUND', 'Posicao nao encontrada nesta modalidade.');
        }

        db.prepare(
          `UPDATE modality_positions
           SET code = ?, name = ?, abbreviation = ?, slot_order = ?, is_required = ?,
               regulation_status = ?, description = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.code ? body.code.toUpperCase() : (current.code as string),
          body.name ?? (current.name as string),
          body.abbreviation ? body.abbreviation.toUpperCase() : (current.abbreviation as string),
          body.slot_order ?? (current.slot_order as number),
          body.is_required !== undefined ? (body.is_required ? 1 : 0) : (current.is_required as number),
          body.regulation_status ?? (current.regulation_status as string),
          body.description !== undefined ? body.description : (current.description as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM modality_positions WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'modality_position',
          entityId: current.id as string,
          action: 'UPDATE',
          before: current,
          after,
          actor,
        });
        return { ...after, is_required: Boolean(after.is_required) };
      });

      res.json({ data: updated });
    })
  );

  router.delete(
    '/:id/positions/:posId',
    asyncHandler((req, res) => {
      const actor = getActor(req);
      withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM modality_positions WHERE id = ? AND modality_id = ?')
          .get(req.params.posId, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'POSITION_NOT_FOUND', 'Posicao nao encontrada nesta modalidade.');
        }
        db.prepare('DELETE FROM modality_positions WHERE id = ?').run(current.id as string);
        recordAuditLog(db, {
          entityType: 'modality_position',
          entityId: current.id as string,
          action: 'DELETE',
          before: current,
          actor,
        });
      });
      res.json({ deleted: true });
    })
  );

  return router;
}
