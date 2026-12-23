import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, optionalDate } from '../lib/validators.ts';

const CreatePersonSchema = z.object({
  person_code: z.string().trim().min(2).max(40).optional(),
  full_name: z.string().trim().min(2).max(160),
  display_name: z.string().trim().min(2).max(100).optional(),
  birth_date: optionalDate,
  nationality: nullableText(80),
  document_code: nullableText(60),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  is_provisional: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

const UpdatePersonSchema = CreatePersonSchema.partial();

function formatPerson(row: Record<string, unknown>) {
  return {
    ...row,
    is_provisional: Boolean(row.is_provisional),
    metadata: parseJsonSafe(row.metadata_json as string | null),
  };
}

export function createPeopleRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const rows = (
        search
          ? db
              .prepare(
                `SELECT p.*,
                  EXISTS(SELECT 1 FROM athletes a WHERE a.person_id = p.id) AS is_athlete,
                  EXISTS(SELECT 1 FROM team_presidents tp WHERE tp.person_id = p.id AND tp.is_current = 1) AS is_current_president
                 FROM people p
                 WHERE LOWER(p.full_name) LIKE ? OR LOWER(p.display_name) LIKE ? OR LOWER(p.person_code) LIKE ?
                 ORDER BY p.display_name ASC`
              )
              .all(`%${search}%`, `%${search}%`, `%${search}%`)
          : db
              .prepare(
                `SELECT p.*,
                  EXISTS(SELECT 1 FROM athletes a WHERE a.person_id = p.id) AS is_athlete,
                  EXISTS(SELECT 1 FROM team_presidents tp WHERE tp.person_id = p.id AND tp.is_current = 1) AS is_current_president
                 FROM people p
                 ORDER BY p.created_at DESC`
              )
              .all()
      ) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((r) => ({
          ...formatPerson(r),
          is_athlete: Boolean(r.is_athlete),
          is_current_president: Boolean(r.is_current_president),
        })),
        total: rows.length,
      });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const row = db
        .prepare('SELECT * FROM people WHERE id = ? OR person_code = ?')
        .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        throw new ApiError(404, 'PERSON_NOT_FOUND', 'Pessoa nao encontrada.');
      }

      const athleteProfile = db.prepare('SELECT * FROM athletes WHERE person_id = ?').get(row.id as string);
      const presidencies = db
        .prepare(
          `SELECT tp.*, t.code AS team_code, t.name AS team_name
           FROM team_presidents tp
           JOIN teams t ON t.id = tp.team_id
           WHERE tp.person_id = ?
           ORDER BY tp.is_current DESC, tp.term_start DESC`
        )
        .all(row.id as string);

      res.json({
        data: {
          ...formatPerson(row),
          athlete_profile: athleteProfile ?? null,
          presidencies,
        },
      });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreatePersonSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const id = createId('per');
        const ts = nowIso();
        const code = (body.person_code ?? `PER-${Date.now().toString(36).toUpperCase()}-${id.slice(-4).toUpperCase()}`).toUpperCase();

        db.prepare(
          `INSERT INTO people (
            id, person_code, full_name, display_name, birth_date, nationality,
            document_code, status, is_provisional, metadata_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          code,
          body.full_name,
          body.display_name ?? body.full_name,
          body.birth_date ?? null,
          body.nationality ?? null,
          body.document_code ?? null,
          body.status ?? 'ACTIVE',
          body.is_provisional ? 1 : 0,
          body.metadata ? JSON.stringify(body.metadata) : null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM people WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'person',
          entityId: id,
          action: 'CREATE',
          after: formatPerson(row),
          actor,
        });
        return formatPerson(row);
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdatePersonSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM people WHERE id = ? OR person_code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'PERSON_NOT_FOUND', 'Pessoa nao encontrada.');
        }

        const nextMetadata =
          body.metadata !== undefined
            ? body.metadata === null
              ? null
              : JSON.stringify(body.metadata)
            : (current.metadata_json as string | null);

        db.prepare(
          `UPDATE people
           SET full_name = ?, display_name = ?, birth_date = ?, nationality = ?,
               document_code = ?, status = ?, is_provisional = ?, metadata_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.full_name ?? (current.full_name as string),
          body.display_name ?? (current.display_name as string),
          body.birth_date !== undefined ? body.birth_date : (current.birth_date as string | null),
          body.nationality !== undefined ? body.nationality : (current.nationality as string | null),
          body.document_code !== undefined ? body.document_code : (current.document_code as string | null),
          body.status ?? (current.status as string),
          body.is_provisional !== undefined ? (body.is_provisional ? 1 : 0) : (current.is_provisional as number),
          nextMetadata,
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM people WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'person',
          entityId: current.id as string,
          action: 'UPDATE',
          before: formatPerson(current),
          after: formatPerson(after),
          actor,
        });
        return formatPerson(after);
      });

      res.json({ data: updated });
    })
  );

  return router;
}
