import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, optionalDate } from '../lib/validators.ts';

const UpdateDraftEventSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(['PLANNED', 'ORDER_PENDING', 'ORDER_CONFIRMED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  rounds_count: z.number().int().min(1).max(20).nullable().optional(),
  scheduled_date: optionalDate,
  notes: nullableText(600),
});

const UpdatePickSchema = z.object({
  current_team_id: z.string().trim().min(1).optional(),
  selected_athlete_id: nullableText(80),
  status: z.enum(['OPEN', 'ASSIGNED', 'TRADED', 'LOCKED']).optional(),
  notes: nullableText(400),
});

const SwapPicksSchema = z.object({
  pick_a_id: z.string().trim().min(1),
  pick_b_id: z.string().trim().min(1),
  reason: nullableText(300),
});

const CreatePickSchema = z.object({
  round_number: z.number().int().min(1).max(30),
  pick_in_round: z.number().int().min(1).max(100),
  overall_pick: z.number().int().min(1).max(3000),
  original_team_id: z.string().trim().min(1),
  current_team_id: z.string().trim().min(1).optional(),
  notes: nullableText(400),
});

export function createDraftRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/events',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT de.*,
            (SELECT COUNT(*) FROM draft_picks dp WHERE dp.draft_event_id = de.id) AS total_picks,
            (SELECT COUNT(*) FROM draft_picks dp WHERE dp.draft_event_id = de.id AND dp.selected_athlete_id IS NOT NULL) AS assigned_picks,
            (SELECT COUNT(*) FROM draft_picks dp WHERE dp.draft_event_id = de.id AND dp.original_team_id != dp.current_team_id) AS traded_picks
           FROM draft_events de
           ORDER BY de.year DESC`
        )
        .all();
      res.json({ data: rows, total: rows.length });
    })
  );

  router.get(
    '/:year',
    asyncHandler((req, res) => {
      const year = Number(req.params.year);
      if (!Number.isInteger(year)) {
        throw new ApiError(400, 'INVALID_DRAFT_YEAR', 'Ano do draft invalido.');
      }

      const event = db.prepare('SELECT * FROM draft_events WHERE year = ?').get(year) as
        | Record<string, unknown>
        | undefined;
      if (!event) {
        throw new ApiError(404, 'DRAFT_EVENT_NOT_FOUND', `Evento de Draft ${year} nao encontrado.`);
      }

      const roundFilter = req.query.round ? Number(req.query.round) : null;
      const picks = (
        roundFilter && Number.isInteger(roundFilter)
          ? db
              .prepare(
                `SELECT dp.*,
                  ot.code AS original_team_code, ot.name AS original_team_name, ot.short_name AS original_team_short,
                  ct.code AS current_team_code, ct.name AS current_team_name, ct.short_name AS current_team_short,
                  a.athlete_code, p.display_name AS selected_athlete_name
                 FROM draft_picks dp
                 JOIN teams ot ON ot.id = dp.original_team_id
                 JOIN teams ct ON ct.id = dp.current_team_id
                 LEFT JOIN athletes a ON a.id = dp.selected_athlete_id
                 LEFT JOIN people p ON p.id = a.person_id
                 WHERE dp.draft_event_id = ? AND dp.round_number = ?
                 ORDER BY dp.overall_pick ASC`
              )
              .all(event.id as string, roundFilter)
          : db
              .prepare(
                `SELECT dp.*,
                  ot.code AS original_team_code, ot.name AS original_team_name, ot.short_name AS original_team_short,
                  ct.code AS current_team_code, ct.name AS current_team_name, ct.short_name AS current_team_short,
                  a.athlete_code, p.display_name AS selected_athlete_name
                 FROM draft_picks dp
                 JOIN teams ot ON ot.id = dp.original_team_id
                 JOIN teams ct ON ct.id = dp.current_team_id
                 LEFT JOIN athletes a ON a.id = dp.selected_athlete_id
                 LEFT JOIN people p ON p.id = a.person_id
                 WHERE dp.draft_event_id = ?
                 ORDER BY dp.overall_pick ASC`
              )
              .all(event.id as string)
      ) as Array<Record<string, unknown>>;

      res.json({
        data: {
          event,
          picks: picks.map((pk) => ({
            ...pk,
            was_traded: pk.original_team_id !== pk.current_team_id,
          })),
          total_picks: picks.length,
        },
      });
    })
  );

  router.patch(
    '/:year',
    asyncHandler((req, res) => {
      const year = Number(req.params.year);
      const body = UpdateDraftEventSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM draft_events WHERE year = ?').get(year) as
          | Record<string, unknown>
          | undefined;
        if (!current) throw new ApiError(404, 'DRAFT_EVENT_NOT_FOUND', 'Evento de Draft nao encontrado.');

        db.prepare(
          `UPDATE draft_events
           SET name = ?, status = ?, rounds_count = ?, scheduled_date = ?, notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.name ?? (current.name as string),
          body.status ?? (current.status as string),
          body.rounds_count !== undefined ? body.rounds_count : (current.rounds_count as number | null),
          body.scheduled_date !== undefined ? body.scheduled_date : (current.scheduled_date as string | null),
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM draft_events WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'draft_event',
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

  router.post(
    '/:year/picks',
    asyncHandler((req, res) => {
      const year = Number(req.params.year);
      const body = CreatePickSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const event = db.prepare('SELECT id FROM draft_events WHERE year = ?').get(year) as { id: string } | undefined;
        if (!event) throw new ApiError(404, 'DRAFT_EVENT_NOT_FOUND', 'Evento de Draft nao encontrado.');

        const origTeam = db
          .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
          .get(body.original_team_id, body.original_team_id) as { id: string } | undefined;
        if (!origTeam) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe original nao encontrada.');

        let currTeamId = origTeam.id;
        if (body.current_team_id) {
          const ct = db
            .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
            .get(body.current_team_id, body.current_team_id) as { id: string } | undefined;
          if (!ct) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe atual nao encontrada.');
          currTeamId = ct.id;
        }

        const id = createId('pick');
        db.prepare(
          `INSERT INTO draft_picks (
            id, draft_event_id, round_number, pick_in_round, overall_pick,
            original_team_id, current_team_id, selected_athlete_id, status, notes, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
        ).run(
          id,
          event.id,
          body.round_number,
          body.pick_in_round,
          body.overall_pick,
          origTeam.id,
          currTeamId,
          origTeam.id === currTeamId ? 'OPEN' : 'TRADED',
          body.notes ?? null,
          nowIso()
        );

        const row = db.prepare('SELECT * FROM draft_picks WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'draft_pick',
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

  // Swap the draft order positions between two picks (e.g., lottery adjustment)
  router.post(
    '/:year/swap',
    asyncHandler((req, res) => {
      const year = Number(req.params.year);
      const body = SwapPicksSchema.parse(req.body);
      const actor = getActor(req);

      const swapped = withTransaction(db, () => {
        const event = db.prepare('SELECT id FROM draft_events WHERE year = ?').get(year) as { id: string } | undefined;
        if (!event) throw new ApiError(404, 'DRAFT_EVENT_NOT_FOUND', 'Evento de Draft nao encontrado.');

        const pickA = db
          .prepare('SELECT * FROM draft_picks WHERE id = ? AND draft_event_id = ?')
          .get(body.pick_a_id, event.id) as Record<string, unknown> | undefined;
        const pickB = db
          .prepare('SELECT * FROM draft_picks WHERE id = ? AND draft_event_id = ?')
          .get(body.pick_b_id, event.id) as Record<string, unknown> | undefined;

        if (!pickA || !pickB) {
          throw new ApiError(404, 'DRAFT_PICK_NOT_FOUND', 'Uma ou ambas as escolhas nao foram encontradas neste Draft.');
        }

        const ts = nowIso();
        // Temporarily park pickA outside unique constraint
        db.prepare(
          'UPDATE draft_picks SET current_team_id = ?, updated_at = ? WHERE id = ?'
        ).run(pickB.current_team_id as string, ts, pickA.id as string);
        db.prepare(
          'UPDATE draft_picks SET current_team_id = ?, updated_at = ? WHERE id = ?'
        ).run(pickA.current_team_id as string, ts, pickB.id as string);

        const afterA = db.prepare('SELECT * FROM draft_picks WHERE id = ?').get(pickA.id as string);
        const afterB = db.prepare('SELECT * FROM draft_picks WHERE id = ?').get(pickB.id as string);

        recordAuditLog(db, {
          entityType: 'draft_pick',
          entityId: `${pickA.id}<->${pickB.id}`,
          action: 'DRAFT_UPDATE',
          before: { pickA, pickB },
          after: { pickA: afterA, pickB: afterB },
          actor,
          reason: body.reason ?? 'Troca de ordem/posse no Draft',
        });

        return { pickA: afterA, pickB: afterB };
      });

      res.json({ data: swapped });
    })
  );

  // Update individual pick (trade owner keeping original_team_id or select athlete)
  router.patch(
    '/picks/:pickId',
    asyncHandler((req, res) => {
      const body = UpdatePickSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM draft_picks WHERE id = ?').get(req.params.pickId) as
          | Record<string, unknown>
          | undefined;
        if (!current) throw new ApiError(404, 'DRAFT_PICK_NOT_FOUND', 'Escolha de Draft nao encontrada.');

        if (current.status === 'LOCKED' && body.status !== 'LOCKED') {
          throw new ApiError(409, 'DRAFT_PICK_LOCKED', 'Esta escolha de Draft esta travada.');
        }

        let nextTeamId = current.current_team_id as string;
        if (body.current_team_id) {
          const team = db
            .prepare('SELECT id FROM teams WHERE id = ? OR code = ?')
            .get(body.current_team_id, body.current_team_id) as { id: string } | undefined;
          if (!team) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe informada nao encontrada.');
          nextTeamId = team.id;
        }

        let nextAthleteId = current.selected_athlete_id as string | null;
        if (body.selected_athlete_id !== undefined) {
          if (body.selected_athlete_id === null || body.selected_athlete_id === '') {
            nextAthleteId = null;
          } else {
            const athlete = db.prepare('SELECT id FROM athletes WHERE id = ? OR athlete_code = ?').get(
              body.selected_athlete_id,
              body.selected_athlete_id
            ) as { id: string } | undefined;
            if (!athlete) throw new ApiError(404, 'ATHLETE_NOT_FOUND', 'Atleta informado nao encontrado.');

            const dup = db
              .prepare(
                'SELECT overall_pick FROM draft_picks WHERE draft_event_id = ? AND selected_athlete_id = ? AND id != ?'
              )
              .get(current.draft_event_id as string, athlete.id, current.id as string) as
              | { overall_pick: number }
              | undefined;
            if (dup) {
              throw new ApiError(
                409,
                'ATHLETE_ALREADY_DRAFTED',
                `Este atleta ja foi selecionado na escolha #${dup.overall_pick} deste Draft.`
              );
            }
            nextAthleteId = athlete.id;
          }
        }

        const nextStatus =
          body.status ??
          (nextAthleteId
            ? 'ASSIGNED'
            : nextTeamId !== current.original_team_id
              ? 'TRADED'
              : (current.status as string));

        db.prepare(
          `UPDATE draft_picks
           SET current_team_id = ?, selected_athlete_id = ?, status = ?, notes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          nextTeamId,
          nextAthleteId,
          nextStatus,
          body.notes !== undefined ? body.notes : (current.notes as string | null),
          nowIso(),
          current.id as string
        );

        const after = db
          .prepare(
            `SELECT dp.*,
              ot.code AS original_team_code, ot.name AS original_team_name,
              ct.code AS current_team_code, ct.name AS current_team_name,
              p.display_name AS selected_athlete_name
             FROM draft_picks dp
             JOIN teams ot ON ot.id = dp.original_team_id
             JOIN teams ct ON ct.id = dp.current_team_id
             LEFT JOIN athletes a ON a.id = dp.selected_athlete_id
             LEFT JOIN people p ON p.id = a.person_id
             WHERE dp.id = ?`
          )
          .get(current.id as string) as Record<string, unknown>;

        recordAuditLog(db, {
          entityType: 'draft_pick',
          entityId: current.id as string,
          action: 'DRAFT_UPDATE',
          before: current,
          after,
          actor,
        });

        return { ...after, was_traded: after.original_team_id !== after.current_team_id };
      });

      res.json({ data: updated });
    })
  );

  return router;
}
