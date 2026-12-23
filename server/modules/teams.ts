import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso, toSlug } from '../lib/id.ts';
import { getActor, nullableText, TeamStatusEnum } from '../lib/validators.ts';

const CreateTeamSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().min(2).max(16),
  city: nullableText(80),
  country: nullableText(80),
  founded_year: z.number().int().min(1900).max(2100).nullable().optional(),
  status: TeamStatusEnum.optional(),
  is_official: z.boolean().optional(),
  is_provisional: z.boolean().optional(),
  notes: nullableText(800),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

const UpdateTeamSchema = CreateTeamSchema.partial();

function formatTeamRow(row: Record<string, unknown>) {
  return {
    ...row,
    is_official: Boolean(row.is_official),
    is_provisional: Boolean(row.is_provisional),
    metadata: parseJsonSafe(row.metadata_json as string | null),
  };
}

export function createTeamsRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (status) {
        clauses.push('t.status = ?');
        params.push(status);
      }
      if (search) {
        clauses.push('(LOWER(t.name) LIKE ? OR LOWER(t.code) LIKE ? OR LOWER(t.short_name) LIKE ? OR LOWER(COALESCE(t.city, \'\')) LIKE ?)');
        const like = `%${search}%`;
        params.push(like, like, like, like);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT t.*,
            tp.person_id AS president_person_id,
            p.display_name AS president_name,
            tp.role_title AS president_role_title,
            (SELECT COUNT(*) FROM rosters r WHERE r.team_id = t.id) AS rosters_count
           FROM teams t
           LEFT JOIN team_presidents tp ON tp.team_id = t.id AND tp.is_current = 1
           LEFT JOIN people p ON p.id = tp.person_id
           ${where}
           ORDER BY COALESCE(t.official_order, 9999) ASC, t.code ASC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      res.json({ data: rows.map(formatTeamRow), total: rows.length });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const row = db
        .prepare('SELECT * FROM teams WHERE id = ? OR code = ? OR slug = ?')
        .get(req.params.id, req.params.id, req.params.id) as Record<string, unknown> | undefined;
      if (!row) {
        throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');
      }

      const presidents = db
        .prepare(
          `SELECT tp.*, p.full_name, p.display_name, p.nationality
           FROM team_presidents tp
           JOIN people p ON p.id = tp.person_id
           WHERE tp.team_id = ?
           ORDER BY tp.is_current DESC, tp.term_start DESC`
        )
        .all(row.id as string) as Array<Record<string, unknown>>;

      const rosters = db
        .prepare(
          `SELECT r.*, m.name AS modality_name, m.code AS modality_code, s.name AS season_name,
            (SELECT COUNT(*) FROM roster_entries re WHERE re.roster_id = r.id AND re.is_active = 1) AS active_athletes_count
           FROM rosters r
           JOIN modalities m ON m.id = r.modality_id
           JOIN seasons s ON s.id = r.season_id
           WHERE r.team_id = ?
           ORDER BY s.year DESC, m.display_order ASC`
        )
        .all(row.id as string);

      const draftPicks = db
        .prepare(
          `SELECT dp.*, de.year AS draft_year, de.name AS draft_name
           FROM draft_picks dp
           JOIN draft_events de ON de.id = dp.draft_event_id
           WHERE dp.current_team_id = ?
           ORDER BY de.year ASC, dp.overall_pick ASC`
        )
        .all(row.id as string);

      res.json({
        data: {
          ...formatTeamRow(row),
          presidents: presidents.map((p) => ({ ...p, is_current: Boolean(p.is_current) })),
          rosters,
          draft_picks: draftPicks,
        },
      });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateTeamSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const id = createId('team');
        const ts = nowIso();
        const code = body.code.toUpperCase();
        const slug = toSlug(body.name);

        db.prepare(
          `INSERT INTO teams (
            id, code, name, short_name, slug, city, country, founded_year,
            status, is_official, is_provisional, official_order, notes, metadata_json,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
        ).run(
          id,
          code,
          body.name,
          body.short_name.toUpperCase(),
          slug,
          body.city ?? null,
          body.country ?? null,
          body.founded_year ?? null,
          body.status ?? 'PENDING_SETUP',
          body.is_official !== undefined ? (body.is_official ? 1 : 0) : 1,
          body.is_provisional !== undefined ? (body.is_provisional ? 1 : 0) : 0,
          body.notes ?? null,
          body.metadata ? JSON.stringify(body.metadata) : null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM teams WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'team',
          entityId: id,
          action: 'CREATE',
          after: formatTeamRow(row),
          actor,
        });
        return formatTeamRow(row);
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdateTeamSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM teams WHERE id = ? OR code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');
        }

        const nextName = body.name ?? (current.name as string);
        const nextSlug = body.name ? toSlug(body.name) : (current.slug as string);
        const nextMetadata =
          body.metadata !== undefined
            ? body.metadata === null
              ? null
              : JSON.stringify(body.metadata)
            : (current.metadata_json as string | null);

        db.prepare(
          `UPDATE teams
           SET code = ?, name = ?, short_name = ?, slug = ?, city = ?, country = ?,
               founded_year = ?, status = ?, is_official = ?, is_provisional = ?,
               notes = ?, metadata_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.code ? body.code.toUpperCase() : (current.code as string),
          nextName,
          body.short_name ? body.short_name.toUpperCase() : (current.short_name as string),
          nextSlug,
          body.city !== undefined ? body.city : (current.city as string | null),
          body.country !== undefined ? body.country : (current.country as string | null),
          body.founded_year !== undefined ? body.founded_year : (current.founded_year as number | null),
          body.status ?? (current.status as string),
          body.is_official !== undefined ? (body.is_official ? 1 : 0) : (current.is_official as number),
          body.is_provisional !== undefined ? (body.is_provisional ? 1 : 0) : (current.is_provisional as number),
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nextMetadata,
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM teams WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'team',
          entityId: current.id as string,
          action: 'UPDATE',
          before: formatTeamRow(current),
          after: formatTeamRow(after),
          actor,
        });
        return formatTeamRow(after);
      });

      res.json({ data: updated });
    })
  );

  router.get(
    '/:id/presidents',
    asyncHandler((req, res) => {
      const team = db
        .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
        .get(req.params.id, req.params.id) as { id: string } | undefined;
      if (!team) {
        throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');
      }

      const rows = db
        .prepare(
          `SELECT tp.*, p.person_code, p.full_name, p.display_name, p.nationality
           FROM team_presidents tp
           JOIN people p ON p.id = tp.person_id
           WHERE tp.team_id = ?
           ORDER BY tp.is_current DESC, tp.term_start DESC`
        )
        .all(team.id) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((r) => ({ ...r, is_current: Boolean(r.is_current) })),
        total: rows.length,
      });
    })
  );

  router.get(
    '/:id/rosters',
    asyncHandler((req, res) => {
      const team = db
        .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
        .get(req.params.id, req.params.id) as { id: string } | undefined;
      if (!team) {
        throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');
      }

      const rows = db
        .prepare(
          `SELECT r.*, m.name AS modality_name, m.code AS modality_code, s.name AS season_name,
            (SELECT COUNT(*) FROM roster_entries re WHERE re.roster_id = r.id AND re.is_active = 1) AS active_athletes_count
           FROM rosters r
           JOIN modalities m ON m.id = r.modality_id
           JOIN seasons s ON s.id = r.season_id
           WHERE r.team_id = ?
           ORDER BY s.year DESC, m.display_order ASC`
        )
        .all(team.id);

      res.json({ data: rows, total: rows.length });
    })
  );

  return router;
}
