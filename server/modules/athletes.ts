import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { AthleteStatusEnum, getActor, nullableText, optionalDate } from '../lib/validators.ts';

const CreateAthleteSchema = z.object({
  person_id: z.string().trim().min(1).optional(),
  // Convenience inline person creation inside same atomic transaction
  person: z
    .object({
      full_name: z.string().trim().min(2).max(160),
      display_name: z.string().trim().min(2).max(100).optional(),
      birth_date: optionalDate,
      nationality: nullableText(80),
      document_code: nullableText(60),
    })
    .optional(),
  athlete_code: z.string().trim().min(2).max(40).optional(),
  status: AthleteStatusEnum.optional(),
  draft_eligible: z.boolean().optional(),
  draft_year: z.number().int().min(2024).max(2100).nullable().optional(),
  dominant_hand_or_side: nullableText(40),
  bio_notes: nullableText(800),
});

const UpdateAthleteSchema = z.object({
  status: AthleteStatusEnum.optional(),
  draft_eligible: z.boolean().optional(),
  draft_year: z.number().int().min(2024).max(2100).nullable().optional(),
  dominant_hand_or_side: nullableText(40),
  bio_notes: nullableText(800),
});

export function createAthletesRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const draftEligible = req.query.draft_eligible;

      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (search) {
        clauses.push('(LOWER(p.full_name) LIKE ? OR LOWER(p.display_name) LIKE ? OR LOWER(a.athlete_code) LIKE ?)');
        const like = `%${search}%`;
        params.push(like, like, like);
      }
      if (status) {
        clauses.push('a.status = ?');
        params.push(status);
      }
      if (draftEligible === 'true' || draftEligible === '1') {
        clauses.push('a.draft_eligible = 1');
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT a.*,
            p.person_code, p.full_name, p.display_name, p.birth_date, p.nationality,
            (SELECT COUNT(*) FROM roster_entries re WHERE re.athlete_id = a.id AND re.is_active = 1) AS active_rosters_count
           FROM athletes a
           JOIN people p ON p.id = a.person_id
           ${where}
           ORDER BY p.display_name ASC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((r) => ({ ...r, draft_eligible: Boolean(r.draft_eligible) })),
        total: rows.length,
      });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const row = db
        .prepare(
          `SELECT a.*, p.person_code, p.full_name, p.display_name, p.birth_date, p.nationality, p.status AS person_status
           FROM athletes a
           JOIN people p ON p.id = a.person_id
           WHERE a.id = ? OR a.athlete_code = ?`
        )
        .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;

      if (!row) {
        throw new ApiError(404, 'ATHLETE_NOT_FOUND', 'Atleta nao encontrado.');
      }

      const rosters = db
        .prepare(
          `SELECT re.*, r.name AS roster_name, t.code AS team_code, t.name AS team_name,
                  m.code AS modality_code, m.name AS modality_name, s.year AS season_year,
                  mp.name AS primary_position_name, mp.abbreviation AS primary_position_abbr
           FROM roster_entries re
           JOIN rosters r ON r.id = re.roster_id
           JOIN teams t ON t.id = r.team_id
           JOIN modalities m ON m.id = r.modality_id
           JOIN seasons s ON s.id = r.season_id
           LEFT JOIN modality_positions mp ON mp.id = re.primary_position_id
           WHERE re.athlete_id = ?
           ORDER BY re.is_active DESC, re.joined_at DESC`
        )
        .all(row.id as string);

      const ratingSnapshots = db
        .prepare(
          `SELECT rs.*, rd.code AS definition_code, rd.name AS definition_name
           FROM rating_snapshots rs
           JOIN rating_definitions rd ON rd.id = rs.definition_id
           WHERE rs.entity_type = 'ATHLETE' AND rs.entity_id = ?
           ORDER BY rs.recorded_at DESC`
        )
        .all(row.id as string);

      res.json({
        data: {
          ...row,
          draft_eligible: Boolean(row.draft_eligible),
          roster_history: rosters,
          rating_snapshots: ratingSnapshots,
        },
      });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateAthleteSchema.parse(req.body);
      const actor = getActor(req);

      if (!body.person_id && !body.person) {
        throw new ApiError(
          400,
          'PERSON_REQUIRED',
          'Informe person_id de uma pessoa existente ou o objeto person para cadastro conjunto.'
        );
      }

      const created = withTransaction(db, () => {
        const ts = nowIso();
        let personId = body.person_id;

        if (!personId && body.person) {
          personId = createId('per');
          const personCode = `PER-${Date.now().toString(36).toUpperCase()}-${personId.slice(-4).toUpperCase()}`;
          db.prepare(
            `INSERT INTO people (
              id, person_code, full_name, display_name, birth_date, nationality,
              document_code, status, is_provisional, metadata_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0, NULL, ?, ?)`
          ).run(
            personId,
            personCode,
            body.person.full_name,
            body.person.display_name ?? body.person.full_name,
            body.person.birth_date ?? null,
            body.person.nationality ?? null,
            body.person.document_code ?? null,
            ts,
            ts
          );
          recordAuditLog(db, {
            entityType: 'person',
            entityId: personId,
            action: 'CREATE',
            after: { id: personId, full_name: body.person.full_name },
            actor,
            reason: 'Criacao atomica junto ao cadastro de atleta',
          });
        }

        const personRow = db.prepare('SELECT id FROM people WHERE id = ?').get(personId!);
        if (!personRow) {
          throw new ApiError(404, 'PERSON_NOT_FOUND', 'Pessoa referenciada nao encontrada.');
        }

        const athleteId = createId('ath');
        const athleteCode = (
          body.athlete_code ?? `ATH-${Date.now().toString(36).toUpperCase()}-${athleteId.slice(-4).toUpperCase()}`
        ).toUpperCase();

        db.prepare(
          `INSERT INTO athletes (
            id, person_id, athlete_code, status, draft_eligible, draft_year,
            dominant_hand_or_side, bio_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          athleteId,
          personId!,
          athleteCode,
          body.status ?? 'FREE_AGENT',
          body.draft_eligible ? 1 : 0,
          body.draft_year ?? null,
          body.dominant_hand_or_side ?? null,
          body.bio_notes ?? null,
          ts,
          ts
        );

        const row = db
          .prepare(
            `SELECT a.*, p.person_code, p.full_name, p.display_name, p.birth_date, p.nationality
             FROM athletes a JOIN people p ON p.id = a.person_id WHERE a.id = ?`
          )
          .get(athleteId) as Record<string, unknown>;

        recordAuditLog(db, {
          entityType: 'athlete',
          entityId: athleteId,
          action: 'CREATE',
          after: { ...row, draft_eligible: Boolean(row.draft_eligible) },
          actor,
        });

        return { ...row, draft_eligible: Boolean(row.draft_eligible) };
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdateAthleteSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM athletes WHERE id = ? OR athlete_code = ?')
          .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;
        if (!current) {
          throw new ApiError(404, 'ATHLETE_NOT_FOUND', 'Atleta nao encontrado.');
        }

        db.prepare(
          `UPDATE athletes
           SET status = ?, draft_eligible = ?, draft_year = ?, dominant_hand_or_side = ?,
               bio_notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.status ?? (current.status as string),
          body.draft_eligible !== undefined ? (body.draft_eligible ? 1 : 0) : (current.draft_eligible as number),
          body.draft_year !== undefined ? body.draft_year : (current.draft_year as number | null),
          body.dominant_hand_or_side !== undefined
            ? body.dominant_hand_or_side
            : (current.dominant_hand_or_side as string | null),
          body.bio_notes !== undefined ? body.bio_notes : (current.bio_notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db
          .prepare(
            `SELECT a.*, p.person_code, p.full_name, p.display_name, p.birth_date, p.nationality
             FROM athletes a JOIN people p ON p.id = a.person_id WHERE a.id = ?`
          )
          .get(current.id as string) as Record<string, unknown>;

        recordAuditLog(db, {
          entityType: 'athlete',
          entityId: current.id as string,
          action: 'UPDATE',
          before: current,
          after,
          actor,
        });

        return { ...after, draft_eligible: Boolean(after.draft_eligible) };
      });

      res.json({ data: updated });
    })
  );

  return router;
}
