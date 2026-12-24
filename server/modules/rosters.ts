import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, SquadRoleEnum } from '../lib/validators.ts';

const CreateRosterSchema = z.object({
  team_id: z.string().trim().min(1),
  modality_id: z.string().trim().min(1),
  season_id: z.string().trim().min(1),
  name: z.string().trim().min(2).max(140).optional(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'LOCKED']).optional(),
  min_athletes: z.number().int().min(0).max(200).nullable().optional(),
  max_athletes: z.number().int().min(0).max(200).nullable().optional(),
  notes: nullableText(600),
});

const UpdateRosterSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'LOCKED']).optional(),
  min_athletes: z.number().int().min(0).max(200).nullable().optional(),
  max_athletes: z.number().int().min(0).max(200).nullable().optional(),
  notes: nullableText(600),
});

const AddRosterEntrySchema = z.object({
  athlete_id: z.string().trim().min(1),
  primary_position_id: nullableText(80),
  secondary_position_id: nullableText(80),
  jersey_number: z.number().int().min(0).max(999).nullable().optional(),
  squad_role: SquadRoleEnum.optional(),
  notes: nullableText(400),
});

const UpdateRosterEntrySchema = z.object({
  primary_position_id: nullableText(80),
  secondary_position_id: nullableText(80),
  jersey_number: z.number().int().min(0).max(999).nullable().optional(),
  squad_role: SquadRoleEnum.optional(),
  is_active: z.boolean().optional(),
  notes: nullableText(400),
});

export function createRostersRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const clauses: string[] = [];
      const params: string[] = [];

      if (typeof req.query.team_id === 'string' && req.query.team_id) {
        clauses.push('r.team_id = ?');
        params.push(req.query.team_id);
      }
      if (typeof req.query.modality_id === 'string' && req.query.modality_id) {
        clauses.push('r.modality_id = ?');
        params.push(req.query.modality_id);
      }
      if (typeof req.query.season_id === 'string' && req.query.season_id) {
        clauses.push('r.season_id = ?');
        params.push(req.query.season_id);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT r.*,
            t.code AS team_code, t.name AS team_name, t.short_name AS team_short_name,
            m.code AS modality_code, m.name AS modality_name,
            s.code AS season_code, s.name AS season_name, s.year AS season_year,
            (SELECT COUNT(*) FROM roster_entries re WHERE re.roster_id = r.id AND re.is_active = 1) AS active_athletes_count
           FROM rosters r
           JOIN teams t ON t.id = r.team_id
           JOIN modalities m ON m.id = r.modality_id
           JOIN seasons s ON s.id = r.season_id
           ${where}
           ORDER BY s.year DESC, m.display_order ASC, t.code ASC`
        )
        .all(...params);

      res.json({ data: rows, total: rows.length });
    })
  );

  router.get(
    '/:id',
    asyncHandler((req, res) => {
      const roster = db
        .prepare(
          `SELECT r.*,
            t.code AS team_code, t.name AS team_name,
            m.code AS modality_code, m.name AS modality_name,
            s.code AS season_code, s.name AS season_name
           FROM rosters r
           JOIN teams t ON t.id = r.team_id
           JOIN modalities m ON m.id = r.modality_id
           JOIN seasons s ON s.id = r.season_id
           WHERE r.id = ? OR r.code = ?`
        )
        .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;

      if (!roster) {
        throw new ApiError(404, 'ROSTER_NOT_FOUND', 'Elenco nao encontrado.');
      }

      const entries = db
        .prepare(
          `SELECT re.*,
            a.athlete_code, a.status AS athlete_status,
            p.full_name AS athlete_full_name, p.display_name AS athlete_name,
            pp.name AS primary_position_name, pp.abbreviation AS primary_position_abbr,
            sp.name AS secondary_position_name, sp.abbreviation AS secondary_position_abbr
           FROM roster_entries re
           JOIN athletes a ON a.id = re.athlete_id
           JOIN people p ON p.id = a.person_id
           LEFT JOIN modality_positions pp ON pp.id = re.primary_position_id
           LEFT JOIN modality_positions sp ON sp.id = re.secondary_position_id
           WHERE re.roster_id = ?
           ORDER BY re.is_active DESC, re.jersey_number ASC, p.display_name ASC`
        )
        .all(roster.id as string) as Array<Record<string, unknown>>;

      res.json({
        data: {
          ...roster,
          entries: entries.map((e) => ({ ...e, is_active: Boolean(e.is_active) })),
        },
      });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateRosterSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const team = db
          .prepare('SELECT id, code, name FROM teams WHERE id = ? OR code = ?')
          .get(body.team_id, body.team_id) as { id: string; code: string; name: string } | undefined;
        if (!team) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');

        const mod = db
          .prepare('SELECT id, code, name, roster_min_size, roster_max_size FROM modalities WHERE id = ? OR code = ?')
          .get(body.modality_id, body.modality_id) as
          | { id: string; code: string; name: string; roster_min_size: number | null; roster_max_size: number | null }
          | undefined;
        if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');

        const season = db
          .prepare('SELECT id, code, year FROM seasons WHERE id = ? OR code = ?')
          .get(body.season_id, body.season_id) as { id: string; code: string; year: number } | undefined;
        if (!season) throw new ApiError(404, 'SEASON_NOT_FOUND', 'Temporada nao encontrada.');

        const minSize = body.min_athletes !== undefined ? body.min_athletes : mod.roster_min_size;
        const maxSize = body.max_athletes !== undefined ? body.max_athletes : mod.roster_max_size;
        if (minSize !== null && maxSize !== null && minSize > maxSize) {
          throw new ApiError(422, 'INVALID_ROSTER_BOUNDS', 'min_athletes nao pode ser maior que max_athletes.');
        }

        const id = createId('ros');
        const code = `ROS-${team.code}-${mod.code}-${season.code}`;
        const ts = nowIso();

        db.prepare(
          `INSERT INTO rosters (
            id, code, team_id, modality_id, season_id, name, status,
            min_athletes, max_athletes, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          code,
          team.id,
          mod.id,
          season.id,
          body.name ?? `${team.name} — ${mod.name} (${season.year})`,
          body.status ?? 'DRAFT',
          minSize ?? null,
          maxSize ?? null,
          body.notes ?? null,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM rosters WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'roster',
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
      const body = UpdateRosterSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM rosters WHERE id = ?').get(req.params.id) as
          | Record<string, unknown>
          | undefined;
        if (!current) throw new ApiError(404, 'ROSTER_NOT_FOUND', 'Elenco nao encontrado.');

        const minSize = body.min_athletes !== undefined ? body.min_athletes : (current.min_athletes as number | null);
        const maxSize = body.max_athletes !== undefined ? body.max_athletes : (current.max_athletes as number | null);
        if (minSize !== null && maxSize !== null && minSize > maxSize) {
          throw new ApiError(422, 'INVALID_ROSTER_BOUNDS', 'min_athletes nao pode ser maior que max_athletes.');
        }

        db.prepare(
          `UPDATE rosters
           SET name = ?, status = ?, min_athletes = ?, max_athletes = ?, notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.name ?? (current.name as string),
          body.status ?? (current.status as string),
          minSize,
          maxSize,
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM rosters WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'roster',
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

  // Add athlete to roster with cross-team duplicate prevention & modality position integrity
  router.post(
    '/:id/entries',
    asyncHandler((req, res) => {
      const body = AddRosterEntrySchema.parse(req.body);
      const actor = getActor(req);

      const entry = withTransaction(db, () => {
        const roster = db.prepare('SELECT * FROM rosters WHERE id = ?').get(req.params.id) as
          | {
              id: string;
              modality_id: string;
              season_id: string;
              team_id: string;
              status: string;
              max_athletes: number | null;
            }
          | undefined;
        if (!roster) throw new ApiError(404, 'ROSTER_NOT_FOUND', 'Elenco nao encontrado.');
        if (roster.status === 'LOCKED') {
          throw new ApiError(409, 'ROSTER_LOCKED', 'Este elenco esta travado e nao aceita alteracoes.');
        }

        const athlete = db.prepare('SELECT id, status FROM athletes WHERE id = ?').get(body.athlete_id) as
          | { id: string; status: string }
          | undefined;
        if (!athlete) throw new ApiError(404, 'ATHLETE_NOT_FOUND', 'Atleta nao encontrado.');

        // Prevent active enrollment in two different teams for the same modality and season
        const activeConflict = db
          .prepare(
            `SELECT r.id AS roster_id, t.name AS team_name
             FROM roster_entries re
             JOIN rosters r ON r.id = re.roster_id
             JOIN teams t ON t.id = r.team_id
             WHERE re.athlete_id = ?
               AND re.is_active = 1
               AND r.modality_id = ?
               AND r.season_id = ?`
          )
          .get(athlete.id, roster.modality_id, roster.season_id) as
          | { roster_id: string; team_name: string }
          | undefined;

        if (activeConflict) {
          throw new ApiError(
            409,
            'ATHLETE_ALREADY_ROSTERED',
            `Este atleta ja possui vinculo ativo nesta modalidade e temporada pela equipe ${activeConflict.team_name}.`
          );
        }

        if (roster.max_athletes !== null) {
          const activeCount = (
            db
              .prepare('SELECT COUNT(*) AS c FROM roster_entries WHERE roster_id = ? AND is_active = 1')
              .get(roster.id) as { c: number }
          ).c;
          if (activeCount >= roster.max_athletes) {
            throw new ApiError(
              422,
              'ROSTER_FULL',
              `Limite maximo de ${roster.max_athletes} atletas atingido para este elenco.`
            );
          }
        }

        if (body.secondary_position_id) {
          const secPos = db
            .prepare('SELECT modality_id FROM modality_positions WHERE id = ?')
            .get(body.secondary_position_id) as { modality_id: string } | undefined;
          if (!secPos || secPos.modality_id !== roster.modality_id) {
            throw new ApiError(
              422,
              'POSITION_MODALITY_MISMATCH',
              'A posicao secundaria nao pertence a modalidade deste elenco.'
            );
          }
        }

        const id = createId('ren');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO roster_entries (
            id, roster_id, athlete_id, primary_position_id, secondary_position_id,
            jersey_number, squad_role, joined_at, left_at, is_active, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?, ?)`
        ).run(
          id,
          roster.id,
          athlete.id,
          body.primary_position_id ?? null,
          body.secondary_position_id ?? null,
          body.jersey_number ?? null,
          body.squad_role ?? 'UNASSIGNED',
          ts,
          body.notes ?? null,
          ts,
          ts
        );

        db.prepare("UPDATE athletes SET status = 'CONTRACTED', updated_at = ? WHERE id = ? AND status IN ('FREE_AGENT', 'DRAFT_PROSPECT')").run(
          ts,
          athlete.id
        );

        const row = db.prepare('SELECT * FROM roster_entries WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'roster_entry',
          entityId: id,
          action: 'ROSTER_MOVE',
          after: row,
          actor,
          reason: `Inclusao do atleta ${athlete.id} no elenco ${roster.id}`,
        });
        return { ...row, is_active: Boolean(row.is_active) };
      });

      res.status(201).json({ data: entry });
    })
  );

  router.patch(
    '/:id/entries/:entryId',
    asyncHandler((req, res) => {
      const body = UpdateRosterEntrySchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db
          .prepare('SELECT * FROM roster_entries WHERE id = ? AND roster_id = ?')
          .get(req.params.entryId, req.params.id) as Record<string, unknown> | undefined;
        if (!current) throw new ApiError(404, 'ROSTER_ENTRY_NOT_FOUND', 'Vinculo de elenco nao encontrado.');

        const roster = db
          .prepare('SELECT id, modality_id, season_id, status, max_athletes FROM rosters WHERE id = ?')
          .get(req.params.id) as {
          id: string;
          modality_id: string;
          season_id: string;
          status: string;
          max_athletes: number | null;
        };
        if (roster.status === 'LOCKED') {
          throw new ApiError(409, 'ROSTER_LOCKED', 'Este elenco esta travado e nao aceita alteracoes.');
        }

        if (body.secondary_position_id) {
          const secPos = db
            .prepare('SELECT modality_id FROM modality_positions WHERE id = ?')
            .get(body.secondary_position_id) as { modality_id: string } | undefined;
          if (!secPos || secPos.modality_id !== roster.modality_id) {
            throw new ApiError(
              422,
              'POSITION_MODALITY_MISMATCH',
              'A posicao secundaria nao pertence a modalidade deste elenco.'
            );
          }
        }

        const wasActive = (current.is_active as number) === 1;
        const nextActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : (current.is_active as number);

        if (nextActive === 1) {
          const activeConflict = db
            .prepare(
              `SELECT r.id AS roster_id, t.name AS team_name
               FROM roster_entries re
               JOIN rosters r ON r.id = re.roster_id
               JOIN teams t ON t.id = r.team_id
               WHERE re.athlete_id = ?
                 AND re.is_active = 1
                 AND r.modality_id = ?
                 AND r.season_id = ?
                 AND re.id != ?`
            )
            .get(
              current.athlete_id as string,
              roster.modality_id,
              roster.season_id,
              current.id as string
            ) as { roster_id: string; team_name: string } | undefined;

          if (activeConflict) {
            throw new ApiError(
              409,
              'ATHLETE_ALREADY_ROSTERED',
              `Este atleta ja possui vinculo ativo nesta modalidade e temporada pela equipe ${activeConflict.team_name}.`
            );
          }

          if (!wasActive && roster.max_athletes !== null) {
            const activeCount = (
              db
                .prepare('SELECT COUNT(*) AS c FROM roster_entries WHERE roster_id = ? AND is_active = 1')
                .get(roster.id) as { c: number }
            ).c;
            if (activeCount >= roster.max_athletes) {
              throw new ApiError(
                422,
                'ROSTER_FULL',
                `Limite maximo de ${roster.max_athletes} atletas atingido para este elenco.`
              );
            }
          }
        }

        const ts = nowIso();
        const nextLeftAt = nextActive === 0 ? ((current.left_at as string | null) ?? ts) : null;

        db.prepare(
          `UPDATE roster_entries
           SET primary_position_id = ?, secondary_position_id = ?, jersey_number = ?,
               squad_role = ?, is_active = ?, left_at = ?, notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.primary_position_id !== undefined
            ? body.primary_position_id
            : (current.primary_position_id as string | null),
          body.secondary_position_id !== undefined
            ? body.secondary_position_id
            : (current.secondary_position_id as string | null),
          body.jersey_number !== undefined ? body.jersey_number : (current.jersey_number as number | null),
          body.squad_role ?? (current.squad_role as string),
          nextActive,
          nextLeftAt,
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          ts,
          current.id as string
        );

        if (!wasActive && nextActive === 1) {
          db.prepare(
            "UPDATE athletes SET status = 'CONTRACTED', updated_at = ? WHERE id = ? AND status IN ('FREE_AGENT', 'DRAFT_PROSPECT')"
          ).run(ts, current.athlete_id as string);
        }

        const after = db.prepare('SELECT * FROM roster_entries WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'roster_entry',
          entityId: current.id as string,
          action: 'UPDATE',
          before: current,
          after,
          actor,
        });
        return { ...after, is_active: Boolean(after.is_active) };
      });

      res.json({ data: updated });
    })
  );

  return router;
}
