import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText } from '../lib/validators.ts';

const SubmitGameRecordSchema = z.object({
  external_match_ref: z.string().trim().min(1).max(120),
  linked_official_match_id: nullableText(80),
  modality_id: z.string().trim().min(1),
  payload: z.record(z.string(), z.unknown()),
  notes: nullableText(400),
});

/**
 * Isolated ingestion channel for Knight League Game simulation outputs.
 * Records stored here NEVER mutate the official `matches`, `stat_records`, or `rating_snapshots` tables.
 */
export function createGameIsolationRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/records',
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT g.*, m.code AS modality_code, m.name AS modality_name
           FROM game_simulation_records g
           JOIN modalities m ON m.id = g.modality_id
           ORDER BY g.received_at DESC
           LIMIT 100`
        )
        .all() as Array<Record<string, unknown>>;

      const blockedAttempts = db
        .prepare(
          `SELECT * FROM entity_audit_log
           WHERE action = 'BLOCKED_GAME_WRITE'
           ORDER BY created_at DESC
           LIMIT 50`
        )
        .all() as Array<Record<string, unknown>>;

      res.json({
        policy: {
          officialWriteAllowed: false,
          isolationMode: 'STRICT_SEPARATE_TABLE',
          description:
            'Registros do Knight League Game sao armazenados em tabela isolada e nunca alteram partidas, ratings ou estatisticas oficiais.',
        },
        data: rows.map((r) => ({
          ...r,
          payload: parseJsonSafe(r.payload_json as string),
        })),
        blockedAttempts: blockedAttempts.map((a) => ({
          ...a,
          after: parseJsonSafe(a.after_json as string | null),
        })),
      });
    })
  );

  router.post(
    '/records',
    asyncHandler((req, res) => {
      const body = SubmitGameRecordSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        const mod = db
          .prepare('SELECT id FROM modalities WHERE id = ? OR code = ?')
          .get(body.modality_id, body.modality_id) as { id: string } | undefined;
        if (!mod) throw new ApiError(404, 'MODALITY_NOT_FOUND', 'Modalidade nao encontrada.');

        if (body.linked_official_match_id) {
          const officialMatch = db
            .prepare('SELECT id FROM matches WHERE id = ? OR match_code = ?')
            .get(body.linked_official_match_id, body.linked_official_match_id);
          if (!officialMatch) {
            throw new ApiError(404, 'MATCH_NOT_FOUND', 'Partida oficial referenciada nao encontrada.');
          }
        }

        const id = createId('gsim');
        const ts = nowIso();
        db.prepare(
          `INSERT INTO game_simulation_records (
            id, external_match_ref, linked_official_match_id, modality_id,
            source_system, payload_json, isolation_status, notes, received_at
          ) VALUES (?, ?, ?, ?, 'KNIGHT_LEAGUE_GAME', ?, 'ISOLATED_NON_OFFICIAL', ?, ?)`
        ).run(
          id,
          body.external_match_ref,
          body.linked_official_match_id ?? null,
          mod.id,
          JSON.stringify(body.payload),
          body.notes ?? 'Recebido em ambiente isolado — nao altera base oficial.',
          ts
        );

        const row = db.prepare('SELECT * FROM game_simulation_records WHERE id = ?').get(id) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'game_simulation_record',
          entityId: id,
          action: 'ISOLATED_INGEST',
          after: { id, external_match_ref: body.external_match_ref, official_mutated: false },
          actor,
          source: 'KNIGHT_LEAGUE_GAME_SANDBOX',
        });

        return {
          ...row,
          payload: parseJsonSafe(row.payload_json as string),
          official_match_mutated: false,
        };
      });

      res.status(201).json({ data: created });
    })
  );

  return router;
}
