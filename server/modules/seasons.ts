import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, optionalDate } from '../lib/validators.ts';

const CreateSeasonSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(100),
  year: z.number().int().min(2024).max(2100),
  status: z.enum(['PLANNED', 'ACTIVE', 'ARCHIVED']).optional(),
  start_date: optionalDate,
  end_date: optionalDate,
  notes: nullableText(500),
});

// code e year sao imutaveis apos a criacao para preservar codigos derivados (ex.: elencos) e integridade historica.
const UpdateSeasonSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    status: z.enum(['PLANNED', 'ACTIVE', 'ARCHIVED']).optional(),
    start_date: optionalDate,
    end_date: optionalDate,
    notes: nullableText(500),
  })
  .strict();

export function createSeasonsRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT s.*,
            (SELECT COUNT(*) FROM competitions c WHERE c.season_id = s.id) AS competitions_count,
            (SELECT COUNT(*) FROM rosters r WHERE r.season_id = s.id) AS rosters_count
           FROM seasons s
           ORDER BY s.year DESC`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateSeasonSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const id = createId('sea');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO seasons (id, code, name, year, status, start_date, end_date, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.code.toUpperCase(),
          body.name,
          body.year,
          body.status ?? 'PLANNED',
          body.start_date ?? null,
          body.end_date ?? null,
          body.notes ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM seasons WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'season',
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
      const body = UpdateSeasonSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM seasons WHERE id = ? OR code = ?').get(req.params.id, req.params.id) as
          | Record<string, unknown>
          | undefined;
        if (!current) throw new ApiError(404, 'SEASON_NOT_FOUND', 'Temporada nao encontrada.');

        db.prepare(
          `UPDATE seasons SET name = ?, status = ?, start_date = ?, end_date = ?, notes = ?, updated_at = ? WHERE id = ?`
        ).run(
          body.name ?? (current.name as string),
          body.status ?? (current.status as string),
          body.start_date !== undefined ? body.start_date : (current.start_date as string | null),
          body.end_date !== undefined ? body.end_date : (current.end_date as string | null),
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM seasons WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'season',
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

  return router;
}
