import { Router } from 'express';
import { z } from 'zod';
import type { KnightDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { parseJsonSafe, recordAuditLog } from '../lib/audit.ts';
import { ApiError, asyncHandler } from '../lib/errors.ts';
import { createId, nowIso } from '../lib/id.ts';
import { getActor, nullableText, optionalDate, RuleVersionStatusEnum } from '../lib/validators.ts';

const CreateRuleVersionSchema = z.object({
  code: z.string().trim().min(2).max(50),
  modality_id: nullableText(80),
  competition_id: nullableText(80),
  version_tag: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2).max(160),
  summary: nullableText(800),
  status: RuleVersionStatusEnum.optional(),
  effective_from: optionalDate,
  effective_to: optionalDate,
  rules_payload: z.record(z.string(), z.unknown()).nullable().optional(),
  supersedes_version_id: nullableText(80),
});

const UpdateRuleVersionSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  version_tag: z.string().trim().min(1).max(40).optional(),
  summary: nullableText(800),
  status: RuleVersionStatusEnum.optional(),
  effective_from: optionalDate,
  effective_to: optionalDate,
  rules_payload: z.record(z.string(), z.unknown()).nullable().optional(),
  lock: z.boolean().optional(),
});

function formatRule(row: Record<string, unknown>) {
  return {
    ...row,
    is_locked: Boolean(row.is_locked),
    rules_payload: parseJsonSafe(row.rules_payload_json as string | null),
  };
}

export function createRulesRouter(db: KnightDb): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler((req, res) => {
      const modalityId = typeof req.query.modality_id === 'string' ? req.query.modality_id : null;
      const rows = (
        modalityId
          ? db
              .prepare(
                `SELECT rv.*, m.code AS modality_code, m.name AS modality_name
                 FROM rule_versions rv
                 LEFT JOIN modalities m ON m.id = rv.modality_id
                 WHERE rv.modality_id = ?
                 ORDER BY rv.created_at DESC`
              )
              .all(modalityId)
          : db
              .prepare(
                `SELECT rv.*, m.code AS modality_code, m.name AS modality_name
                 FROM rule_versions rv
                 LEFT JOIN modalities m ON m.id = rv.modality_id
                 ORDER BY rv.created_at DESC`
              )
              .all()
      ) as Array<Record<string, unknown>>;

      res.json({ data: rows.map(formatRule), total: rows.length });
    })
  );

  router.post(
    '/',
    asyncHandler((req, res) => {
      const body = CreateRuleVersionSchema.parse(req.body);
      const actor = getActor(req);

      const created = withTransaction(db, () => {
        if (body.supersedes_version_id) {
          const prev = db
            .prepare('SELECT id FROM rule_versions WHERE id = ?')
            .get(body.supersedes_version_id) as { id: string } | undefined;
          if (!prev) {
            throw new ApiError(404, 'SUPERSEDED_VERSION_NOT_FOUND', 'Versao anterior referenciada nao encontrada.');
          }
          // Mark superseded version as SUPERSEDED only if status is not already ARCHIVED
          db.prepare(
            "UPDATE rule_versions SET status = 'SUPERSEDED', updated_at = ? WHERE id = ? AND status != 'ARCHIVED'"
          ).run(nowIso(), prev.id);
        }

        const id = createId('rule');
        const ts = nowIso();
        const shouldLock = body.status === 'ACTIVE' ? 1 : 0;

        db.prepare(
          `INSERT INTO rule_versions (
            id, code, modality_id, competition_id, version_tag, title, summary,
            status, effective_from, effective_to, rules_payload_json, is_locked,
            supersedes_version_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          body.code.toUpperCase(),
          body.modality_id ?? null,
          body.competition_id ?? null,
          body.version_tag,
          body.title,
          body.summary ?? null,
          body.status ?? 'DRAFT',
          body.effective_from ?? null,
          body.effective_to ?? null,
          body.rules_payload ? JSON.stringify(body.rules_payload) : null,
          shouldLock,
          body.supersedes_version_id ?? null,
          actor,
          ts,
          ts
        );

        const row = db.prepare('SELECT * FROM rule_versions WHERE id = ?').get(id) as Record<string, unknown>;
        recordAuditLog(db, {
          entityType: 'rule_version',
          entityId: id,
          action: 'RULE_VERSION_CHANGE',
          after: formatRule(row),
          actor,
          reason: body.supersedes_version_id
            ? `Nova versao substituindo ${body.supersedes_version_id}`
            : 'Criacao de nova versao de regulamento',
        });

        return formatRule(row);
      });

      res.status(201).json({ data: created });
    })
  );

  router.patch(
    '/:id',
    asyncHandler((req, res) => {
      const body = UpdateRuleVersionSchema.parse(req.body);
      const actor = getActor(req);

      const updated = withTransaction(db, () => {
        const current = db.prepare('SELECT * FROM rule_versions WHERE id = ? OR code = ?').get(
          req.params.id,
          req.params.id
        ) as Record<string, unknown> | undefined;
        if (!current) throw new ApiError(404, 'RULE_VERSION_NOT_FOUND', 'Versao de regras nao encontrada.');

        const nextLocked = body.lock === true || body.status === 'ACTIVE' ? 1 : (current.is_locked as number);
        const nextPayload =
          body.rules_payload !== undefined
            ? body.rules_payload === null
              ? null
              : JSON.stringify(body.rules_payload)
            : (current.rules_payload_json as string | null);

        // If locked already and attempting to mutate content, SQLite trigger raises RULE_VERSION_LOCKED
        db.prepare(
          `UPDATE rule_versions
           SET title = ?, version_tag = ?, summary = ?, status = ?, effective_from = ?,
               effective_to = ?, rules_payload_json = ?, is_locked = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          body.title ?? (current.title as string),
          body.version_tag ?? (current.version_tag as string),
          body.summary !== undefined ? body.summary : (current.summary as string | null),
          body.status ?? (current.status as string),
          body.effective_from !== undefined ? body.effective_from : (current.effective_from as string | null),
          body.effective_to !== undefined ? body.effective_to : (current.effective_to as string | null),
          nextPayload,
          nextLocked,
          nowIso(),
          current.id as string
        );

        const after = db.prepare('SELECT * FROM rule_versions WHERE id = ?').get(current.id as string) as Record<
          string,
          unknown
        >;
        recordAuditLog(db, {
          entityType: 'rule_version',
          entityId: current.id as string,
          action: nextLocked === 1 && current.is_locked === 0 ? 'LOCK' : 'UPDATE',
          before: formatRule(current),
          after: formatRule(after),
          actor,
        });
        return formatRule(after);
      });

      res.json({ data: updated });
    })
  );

  // Historical audit log
  router.get(
    '/audit-log',
    asyncHandler((req, res) => {
      const entityType = typeof req.query.entity_type === 'string' ? req.query.entity_type : '';
      const action = typeof req.query.action === 'string' ? req.query.action : '';
      const limitRaw = Number(req.query.limit ?? 80);
      const limit = Number.isInteger(limitRaw) && limitRaw > 0 && limitRaw <= 300 ? limitRaw : 80;

      const clauses: string[] = [];
      const params: Array<string | number> = [];

      if (entityType) {
        clauses.push('entity_type = ?');
        params.push(entityType);
      }
      if (action) {
        clauses.push('action = ?');
        params.push(action);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      params.push(limit);

      const rows = db
        .prepare(`SELECT * FROM entity_audit_log ${where} ORDER BY created_at DESC LIMIT ?`)
        .all(...params) as Array<Record<string, unknown>>;

      res.json({
        data: rows.map((r) => ({
          ...r,
          before: parseJsonSafe(r.before_json as string | null),
          after: parseJsonSafe(r.after_json as string | null),
        })),
        total: rows.length,
      });
    })
  );

  return router;
}
