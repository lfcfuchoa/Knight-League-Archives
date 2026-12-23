import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, optionalDate } from '../lib/validators.ts';

const AssignPresidentSchema = z.object({
  team_id: z.string().trim().min(1),
  person_id: z.string().trim().min(1).optional(),
  person: z
    .object({
      full_name: z.string().trim().min(2).max(160),
      display_name: z.string().trim().min(2).max(100).optional(),
      nationality: nullableText(80),
    })
    .optional(),
  role_title: z.string().trim().min(2).max(80).optional(),
  term_start: optionalDate,
  notes: nullableText(400),
});

export function createPresidentsRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const onlyCurrent = req.query.current !== 'false';
      const rows = (
        onlyCurrent
          ? db
              .prepare(
                `SELECT tp.*, t.code AS team_code, t.name AS team_name,
                        p.person_code, p.full_name, p.display_name, p.nationality
                 FROM team_presidents tp
                 JOIN teams t ON t.id = tp.team_id
                 JOIN people p ON p.id = tp.person_id
                 WHERE tp.is_current = 1
                 ORDER BY t.code ASC`
              )
              .all()
          : db
              .prepare(
                `SELECT tp.*, t.code AS team_code, t.name AS team_name,
                        p.person_code, p.full_name, p.display_name, p.nationality
                 FROM team_presidents tp
                 JOIN teams t ON t.id = tp.team_id
                 JOIN people p ON p.id = tp.person_id
                 ORDER BY t.code ASC, tp.is_current DESC, tp.term_start DESC`
              )
              .all()
      ) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((r) => ({ ...r, is_current: Boolean(r.is_current) })),
        total: rows.length,
      });
    })
  );

  // Assign or succeed a team president while preserving full mandate history
  router.post(
    '/assign',
    asyncHandler((req, res) => {
      const body = AssignPresidentSchema.parse(req.body);
      const actor = getActor(req);

      if (!body.person_id && !body.person) {
        throw new ApiError(
          400,
          'PERSON_REQUIRED',
          'Informe person_id ou o objeto person para nomear o presidente.'
        );
      }

      const assigned = withTransaction(db, () => {
        const ts = nowIso();
        const team = db
          .prepare('SELECT id, name FROM teams WHERE id = ? OR code = ?')
          .get(body.team_id, body.team_id) as { id: string; name: string } | undefined;
        if (!team) throw new ApiError(404, 'TEAM_NOT_FOUND', 'Equipe nao encontrada.');

        let personId = body.person_id;
        if (!personId && body.person) {
          personId = createId('per');
          const code = `PER-${Date.now().toString(36).toUpperCase()}-${personId.slice(-4).toUpperCase()}`;
          db.prepare(
            `INSERT INTO people (
              id, person_code, full_name, display_name, nationality, status, is_provisional, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?)`
          ).run(
            personId,
            code,
            body.person.full_name,
            body.person.display_name ?? body.person.full_name,
            body.person.nationality ?? null,
            ts,
            ts
          );
        }

        const person = db.prepare('SELECT id, display_name FROM people WHERE id = ?').get(personId!) as
          | { id: string; display_name: string }
          | undefined;
        if (!person) throw new ApiError(404, 'PERSON_NOT_FOUND', 'Pessoa nao encontrada.');

        // Close previous active mandate cleanly
        const previous = db
          .prepare('SELECT * FROM team_presidents WHERE team_id = ? AND is_current = 1')
          .get(team.id) as Record<string, unknown> | undefined;

        const termStart = body.term_start ?? ts.slice(0, 10);
        if (previous) {
          db.prepare('UPDATE team_presidents SET is_current = 0, term_end = ?, updated_at = ? WHERE id = ?').run(
            termStart,
            ts,
            previous.id as string
          );
        }

        const id = createId('pres');
        db.prepare(
          `INSERT INTO team_presidents (
            id, team_id, person_id, role_title, term_start, term_end, is_current, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?, ?)`
        ).run(id, team.id, person.id, body.role_title ?? 'Presidente', termStart, body.notes ?? null, ts, ts);

        const row = db
          .prepare(
            `SELECT tp.*, t.code AS team_code, t.name AS team_name, p.full_name, p.display_name
             FROM team_presidents tp
             JOIN teams t ON t.id = tp.team_id
             JOIN people p ON p.id = tp.person_id
             WHERE tp.id = ?`
          )
          .get(id) as Record<string, unknown>;

        recordAuditLog(db, {
          entityType: 'team_president',
          entityId: id,
          action: previous ? 'SUCCESSION' : 'ASSIGN',
          before: previous ?? null,
          after: row,
          actor,
          reason: `Designacao de presidencia para ${team.name}`,
        });

        return { ...row, is_current: Boolean(row.is_current) };
      });

      res.status(201).json({ data: assigned });
    })
  );

  return router;
}
