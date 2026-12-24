import { Router, type Request } from 'express';
import type { KnightDb } from '../db/connection.ts';
import { SCHEMA_VERSION } from '../db/schema.ts';

export function createHealthRouter(
  db: KnightDb,
  canViewDetails: (req: Request) => boolean = () => false
): Router {
  const router = Router();

  router.get('/', (req, res) => {
    if (!canViewDetails(req)) {
      res.json({
        service: 'Knight League Core API',
        status: 'ok',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const count = (table: string): number =>
      (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;

    const blockedGameWrites = (
      db
        .prepare("SELECT COUNT(*) AS c FROM entity_audit_log WHERE action = 'BLOCKED_GAME_WRITE'")
        .get() as { c: number }
    ).c;

    const pendingModalities = (
      db
        .prepare("SELECT COUNT(*) AS c FROM modalities WHERE regulation_status = 'PENDING'")
        .get() as { c: number }
    ).c;

    const assignedPresidents = (
      db
        .prepare('SELECT COUNT(*) AS c FROM team_presidents WHERE is_current = 1')
        .get() as { c: number }
    ).c;

    res.json({
      service: 'Knight League Core API',
      schemaVersion: SCHEMA_VERSION,
      databaseEngine: 'SQLite (WAL + FK ON)',
      status: 'ok',
      timestamp: new Date().toISOString(),
      guards: {
        simulationEnginesImplemented: false,
        gameResultsCanOverwriteOfficial: false,
        pendingRegulationsLocked: false,
        blockedGameWriteAttempts: blockedGameWrites,
      },
      counts: {
        modalities: count('modalities'),
        pendingModalities,
        teams: count('teams'),
        assignedPresidents,
        people: count('people'),
        athletes: count('athletes'),
        rosters: count('rosters'),
        rosterEntries: count('roster_entries'),
        seasons: count('seasons'),
        draftEvents: count('draft_events'),
        draftPicks: count('draft_picks'),
        competitions: count('competitions'),
        competitionStages: count('competition_stages'),
        competitionGroups: count('competition_groups'),
        matches: count('matches'),
        gameSandboxRecords: count('game_simulation_records'),
        ratingDefinitions: count('rating_definitions'),
        ratingSnapshots: count('rating_snapshots'),
        statMetricDefinitions: count('stat_metric_definitions'),
        statRecords: count('stat_records'),
        ruleVersions: count('rule_versions'),
        auditLogs: count('entity_audit_log'),
      },
    });
  });

  return router;
}
