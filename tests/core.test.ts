import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.ts';
import { openDatabase, type KnightDb } from '../server/db/connection.ts';
import { initializeSchema } from '../server/db/schema.ts';
import { seedInitialData } from '../server/db/seed.ts';
import { createEphemeralTestAuth } from './_authHelper.ts';

let db: KnightDb;
let server: http.Server;
let baseUrl: string;
let adminToken: string;

async function api(path: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      ...(options.headers ?? {}),
    },
  });
  const json = await res.json();
  return { status: res.status, body: json };
}

before(async () => {
  db = openDatabase(':memory:');
  initializeSchema(db);
  seedInitialData(db);

  const testAuth = createEphemeralTestAuth();
  adminToken = testAuth.sign({
    sub: 'core-test-admin',
    name: 'automated_test',
    system: 'OFFICIAL_ADMIN',
    permissions: ['admin:system', 'game:sandbox:read', 'game:sandbox:write'],
  });

  const app = createApp(db, {
    authProvider: testAuth.provider,
    securityConfig: {
      authIssuer: testAuth.issuer,
      authAudience: testAuth.audience,
      rateLimitMaxRequests: 1000,
      rateLimitWriteMaxRequests: 500,
    },
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Falha ao obter porta de teste');
  baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  db.close();
});

describe('Knight League Core — Integridade e API', () => {
  it('semeia exatamente 12 modalidades, 48 equipes e 48 escolhas no Draft 2027 sem estatisticas inventadas', async () => {
    const health = await api('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.counts.modalities, 12);
    assert.equal(health.body.counts.teams, 48);
    assert.equal(health.body.counts.draftPicks, 48);
    assert.equal(health.body.counts.statRecords, 0);
    assert.equal(health.body.counts.ratingSnapshots, 0);
    assert.equal(health.body.guards.simulationEnginesImplemented, false);
    assert.equal(health.body.guards.gameResultsCanOverwriteOfficial, false);
  });

  it('cadastra, consulta e atualiza equipe preservando unicidade de codigo', async () => {
    const created = await api('/teams', {
      method: 'POST',
      body: JSON.stringify({
        code: 'TST-99',
        name: 'Equipe Teste Integridade',
        short_name: 'ETI',
        city: 'Sao Paulo',
        country: 'Brasil',
      }),
    });
    assert.equal(created.status, 201);
    const teamId = created.body.data.id;

    // Duplicate code must fail with 409
    const dup = await api('/teams', {
      method: 'POST',
      body: JSON.stringify({
        code: 'TST-99',
        name: 'Outra Equipe',
        short_name: 'OEQ',
      }),
    });
    assert.equal(dup.status, 409);

    const updated = await api(`/teams/${teamId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Equipe Teste Atualizada', status: 'ACTIVE', is_provisional: false }),
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.name, 'Equipe Teste Atualizada');
    assert.equal(updated.body.data.status, 'ACTIVE');
  });

  it('gerencia presidentes com no maximo 1 mandato atual e historico preservado', async () => {
    const first = await api('/presidents/assign', {
      method: 'POST',
      body: JSON.stringify({
        team_id: 'team-01',
        person: { full_name: 'Presidente Um Teste' },
        term_start: '2026-01-10',
      }),
    });
    assert.equal(first.status, 201);

    const second = await api('/presidents/assign', {
      method: 'POST',
      body: JSON.stringify({
        team_id: 'team-01',
        person: { full_name: 'Presidente Dois Teste' },
        term_start: '2026-06-01',
      }),
    });
    assert.equal(second.status, 201);

    const history = await api('/teams/team-01/presidents');
    assert.equal(history.status, 200);
    assert.equal(history.body.total, 2);
    const activeCount = history.body.data.filter((p: { is_current: boolean }) => p.is_current).length;
    assert.equal(activeCount, 1);
  });

  it('valida posicoes por modalidade e impede atleta ativo duplicado na mesma modalidade/temporada', async () => {
    // Define a position in MOD-01 and another in MOD-02
    const posMod1 = await api('/modalities/mod-01/positions', {
      method: 'POST',
      body: JSON.stringify({ code: 'GK', name: 'Goleiro', abbreviation: 'GOL', is_required: true }),
    });
    assert.equal(posMod1.status, 201);

    const posMod2 = await api('/modalities/mod-02/positions', {
      method: 'POST',
      body: JSON.stringify({ code: 'PT', name: 'Ponteiro', abbreviation: 'PNT' }),
    });
    assert.equal(posMod2.status, 201);

    // Create athlete
    const athlete = await api('/athletes', {
      method: 'POST',
      body: JSON.stringify({
        person: { full_name: 'Atleta Integridade Silva', nationality: 'Brasil' },
        draft_eligible: true,
        draft_year: 2027,
      }),
    });
    assert.equal(athlete.status, 201);

    // Create two rosters in MOD-01, season-2027
    const r1 = await api('/rosters', {
      method: 'POST',
      body: JSON.stringify({ team_id: 'team-01', modality_id: 'mod-01', season_id: 'season-2027' }),
    });
    const r2 = await api('/rosters', {
      method: 'POST',
      body: JSON.stringify({ team_id: 'team-02', modality_id: 'mod-01', season_id: 'season-2027' }),
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);

    // Wrong modality position MUST fail
    const badPos = await api(`/rosters/${r1.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({
        athlete_id: athlete.body.data.id,
        primary_position_id: posMod2.body.data.id,
      }),
    });
    assert.equal(badPos.status, 422);
    assert.equal(badPos.body.error.code, 'POSITION_MODALITY_MISMATCH');

    // Correct modality position succeeds
    const okEntry = await api(`/rosters/${r1.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({
        athlete_id: athlete.body.data.id,
        primary_position_id: posMod1.body.data.id,
        jersey_number: 10,
        squad_role: 'STARTER',
      }),
    });
    assert.equal(okEntry.status, 201);

    // Same athlete active in another team for same modality/season MUST fail
    const dupRoster = await api(`/rosters/${r2.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({
        athlete_id: athlete.body.data.id,
        primary_position_id: posMod1.body.data.id,
      }),
    });
    assert.equal(dupRoster.status, 409);
    assert.equal(dupRoster.body.error.code, 'ATHLETE_ALREADY_ROSTERED');
  });

  it('permite trade no Draft 2027 preservando original_team_id', async () => {
    const pick = await api('/draft/picks/draft-2027-r1-p01', {
      method: 'PATCH',
      body: JSON.stringify({ current_team_id: 'team-05', notes: 'Trade registrado em teste' }),
    });
    assert.equal(pick.status, 200);
    assert.equal(pick.body.data.original_team_id, 'team-01');
    assert.equal(pick.body.data.current_team_id, 'team-05');
    assert.equal(pick.body.data.was_traded, true);
  });

  it('cria competicao multi-formato e bloqueia sobrescrita automatica vinda do Knight League Game', async () => {
    // Competition in MOD-02 using SETS_BASED format
    await api('/modalities/mod-02', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Modalidade Sets Teste', match_format_type: 'SETS_BASED' }),
    });

    const comp = await api('/competitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'CMP-TEST-01',
        name: 'Copa Teste 2027',
        modality_id: 'mod-02',
        season_id: 'season-2027',
        format_type: 'GROUPS_AND_KNOCKOUT',
      }),
    });
    assert.equal(comp.status, 201);

    const stage = await api(`/competitions/${comp.body.data.id}/stages`, {
      method: 'POST',
      body: JSON.stringify({ stage_order: 1, name: 'Fase de Grupos', stage_type: 'GROUP_STAGE' }),
    });
    assert.equal(stage.status, 201);

    const group = await api(`/competitions/stages/${stage.body.data.id}/groups`, {
      method: 'POST',
      body: JSON.stringify({ code: 'A', name: 'Grupo A', max_teams: 4 }),
    });
    assert.equal(group.status, 201);

    const match = await api('/matches', {
      method: 'POST',
      body: JSON.stringify({
        competition_id: comp.body.data.id,
        stage_id: stage.body.data.id,
        group_id: group.body.data.id,
        match_format_type: 'SETS_BASED',
        participants: [
          { team_id: 'team-01', side_label: 'Lado A' },
          { team_id: 'team-02', side_label: 'Lado B' },
        ],
      }),
    });
    assert.equal(match.status, 201);

    // Attempt from Knight League Game MUST be blocked with HTTP 403
    const blocked = await api(`/matches/${match.body.data.id}/result`, {
      method: 'POST',
      headers: { 'X-Source-System': 'KNIGHT_LEAGUE_GAME' },
      body: JSON.stringify({
        result_payload: { sets: [25, 20], source: 'game' },
        official_winner_team_id: 'team-01',
      }),
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'GAME_RESULT_OVERWRITE_FORBIDDEN');

    // Submit simulation result to isolated sandbox instead — official match stays SCHEDULED!
    const sandbox = await api('/game-isolation/records', {
      method: 'POST',
      body: JSON.stringify({
        external_match_ref: 'KLG-SIM-001',
        linked_official_match_id: match.body.data.id,
        modality_id: 'mod-02',
        payload: { simulated_sets: [[25, 20], [25, 18]] },
      }),
    });
    assert.equal(sandbox.status, 201);
    assert.equal(sandbox.body.data.official_match_mutated, false);

    // Verify official match remained untouched
    const matchesList = await api(`/matches?competition_id=${comp.body.data.id}`);
    assert.equal(matchesList.body.data[0].status, 'SCHEDULED');
    assert.equal(matchesList.body.data[0].result_payload, null);
  });

  it('garante imutabilidade de versoes de regras travadas e encadeamento historico', async () => {
    const lockedRule = await api('/rules', {
      method: 'POST',
      body: JSON.stringify({
        code: 'MOD01-V1',
        modality_id: 'mod-01',
        version_tag: '1.0.0',
        title: 'Regra Oficial V1',
        status: 'ACTIVE',
        rules_payload: { durationMinutes: 40 },
      }),
    });
    assert.equal(lockedRule.status, 201);
    assert.equal(lockedRule.body.data.is_locked, true);

    // Direct mutation on locked rule MUST fail
    const illegalEdit = await api(`/rules/${lockedRule.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Alteracao ilegal' }),
    });
    assert.equal(illegalEdit.status, 409);
    assert.equal(illegalEdit.body.error.code, 'RULE_VERSION_LOCKED');

    // Creating a new version with supersedes_version_id succeeds and marks previous SUPERSEDED
    const v2 = await api('/rules', {
      method: 'POST',
      body: JSON.stringify({
        code: 'MOD01-V2',
        modality_id: 'mod-01',
        version_tag: '2.0.0',
        title: 'Regra Oficial V2',
        status: 'ACTIVE',
        supersedes_version_id: lockedRule.body.data.id,
        rules_payload: { durationMinutes: 45 },
      }),
    });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.data.supersedes_version_id, lockedRule.body.data.id);

    const audit = await api('/rules/audit-log?action=BLOCKED_GAME_WRITE');
    assert.equal(audit.status, 200);
    assert.ok(audit.body.total >= 1);
  });

  it('garante idempotencia do seed e integridade referencial do banco', () => {
    const secondRun = seedInitialData(db);
    assert.equal(secondRun.seeded, false);

    const modalitiesCount = (db.prepare('SELECT COUNT(*) AS c FROM modalities').get() as { c: number }).c;
    const teamsCount = (db.prepare('SELECT COUNT(*) AS c FROM teams').get() as { c: number }).c;
    const draftCount = (db.prepare('SELECT COUNT(*) AS c FROM draft_picks').get() as { c: number }).c;
    const seasonsCount = (db.prepare('SELECT COUNT(*) AS c FROM seasons').get() as { c: number }).c;
    const ruleVersionsCount = (
      db.prepare("SELECT COUNT(*) AS c FROM rule_versions WHERE id = 'rule-core-0-1-0'").get() as { c: number }
    ).c;

    assert.equal(modalitiesCount, 12);
    assert.equal(teamsCount, 49); // 48 oficiais + 1 criada no teste de equipes acima
    assert.equal(draftCount, 48);
    assert.equal(seasonsCount, 1);
    assert.equal(ruleVersionsCount, 1);

    const fkViolations = db.prepare('PRAGMA foreign_key_check').all();
    assert.equal(fkViolations.length, 0);
  });

  it('P2: bloqueia reativacao conflitante no elenco, respeita max_athletes e permite reativacao valida', async () => {
    const athlete = await api('/athletes', {
      method: 'POST',
      body: JSON.stringify({
        person: { full_name: 'Atleta Regressao P2', nationality: 'Brasil' },
        draft_eligible: false,
      }),
    });
    assert.equal(athlete.status, 201);
    const athleteId = athlete.body.data.id;

    const r1 = await api('/rosters', {
      method: 'POST',
      body: JSON.stringify({
        team_id: 'team-03',
        modality_id: 'mod-03',
        season_id: 'season-2027',
        max_athletes: 1,
      }),
    });
    const r2 = await api('/rosters', {
      method: 'POST',
      body: JSON.stringify({
        team_id: 'team-04',
        modality_id: 'mod-03',
        season_id: 'season-2027',
      }),
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);

    const e1 = await api(`/rosters/${r1.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({ athlete_id: athleteId }),
    });
    assert.equal(e1.status, 201);

    // Deactivate entry 1 so athlete becomes free for entry 2
    const deactivate1 = await api(`/rosters/${r1.body.data.id}/entries/${e1.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(deactivate1.status, 200);
    assert.equal(deactivate1.body.data.is_active, false);
    assert.ok(deactivate1.body.data.left_at);

    // Add athlete as active in roster 2 (same modality & season)
    const e2 = await api(`/rosters/${r2.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({ athlete_id: athleteId }),
    });
    assert.equal(e2.status, 201);

    // Attempting to reactivate e1 while e2 is active MUST fail with 409 ATHLETE_ALREADY_ROSTERED
    const conflictReactivate = await api(`/rosters/${r1.body.data.id}/entries/${e1.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: true }),
    });
    assert.equal(conflictReactivate.status, 409);
    assert.equal(conflictReactivate.body.error.code, 'ATHLETE_ALREADY_ROSTERED');

    // Verify DB state stayed consistent (e1 inactive, e2 active)
    const e1Db = db.prepare('SELECT is_active, left_at FROM roster_entries WHERE id = ?').get(e1.body.data.id) as {
      is_active: number;
      left_at: string | null;
    };
    const e2Db = db.prepare('SELECT is_active FROM roster_entries WHERE id = ?').get(e2.body.data.id) as {
      is_active: number;
    };
    assert.equal(e1Db.is_active, 0);
    assert.ok(e1Db.left_at);
    assert.equal(e2Db.is_active, 1);

    // Deactivate e2 and fill r1 up to max_athletes=1 with another athlete to test ROSTER_FULL on reactivation
    const deactivate2 = await api(`/rosters/${r2.body.data.id}/entries/${e2.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(deactivate2.status, 200);

    const otherAthlete = await api('/athletes', {
      method: 'POST',
      body: JSON.stringify({
        person: { full_name: 'Atleta Ocupa Vaga P2', nationality: 'Brasil' },
        draft_eligible: false,
      }),
    });
    assert.equal(otherAthlete.status, 201);

    const filler = await api(`/rosters/${r1.body.data.id}/entries`, {
      method: 'POST',
      body: JSON.stringify({ athlete_id: otherAthlete.body.data.id }),
    });
    assert.equal(filler.status, 201);

    const fullReactivate = await api(`/rosters/${r1.body.data.id}/entries/${e1.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: true }),
    });
    assert.equal(fullReactivate.status, 422);
    assert.equal(fullReactivate.body.error.code, 'ROSTER_FULL');

    // Free slot in r1, reset athlete status to FREE_AGENT, and verify valid reactivation succeeds and syncs status
    const removeFiller = await api(`/rosters/${r1.body.data.id}/entries/${filler.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(removeFiller.status, 200);
    db.prepare("UPDATE athletes SET status = 'FREE_AGENT' WHERE id = ?").run(athleteId);

    const okReactivate = await api(`/rosters/${r1.body.data.id}/entries/${e1.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: true }),
    });
    assert.equal(okReactivate.status, 200);
    assert.equal(okReactivate.body.data.is_active, true);
    assert.equal(okReactivate.body.data.left_at, null);

    const athleteDb = db.prepare('SELECT status FROM athletes WHERE id = ?').get(athleteId) as { status: string };
    assert.equal(athleteDb.status, 'CONTRACTED');
  });

  it('P3: rejeita campos imutaveis no PATCH de competicoes e valida rule_version_id', async () => {
    const comp = await api('/competitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'CMP-P3-01',
        name: 'Competicao P3 Original',
        modality_id: 'mod-04',
        season_id: 'season-2027',
        format_type: 'LEAGUE',
      }),
    });
    assert.equal(comp.status, 201);
    const compId = comp.body.data.id;

    for (const payload of [
      { code: 'CMP-P3-HACK' },
      { modality_id: 'mod-05' },
      { season_id: 'season-2028' },
    ]) {
      const bad = await api(`/competitions/${compId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
    }

    const badRule = await api(`/competitions/${compId}`, {
      method: 'PATCH',
      body: JSON.stringify({ rule_version_id: 'rule-inexistente' }),
    });
    assert.equal(badRule.status, 404);
    assert.equal(badRule.body.error.code, 'RULE_VERSION_NOT_FOUND');

    const dbBefore = db
      .prepare('SELECT code, modality_id, season_id, name, status FROM competitions WHERE id = ?')
      .get(compId) as { code: string; modality_id: string; season_id: string; name: string; status: string };
    assert.equal(dbBefore.code, 'CMP-P3-01');
    assert.equal(dbBefore.modality_id, 'mod-04');
    assert.equal(dbBefore.season_id, 'season-2027');
    assert.equal(dbBefore.name, 'Competicao P3 Original');

    const validPatch = await api(`/competitions/${compId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Competicao P3 Atualizada',
        status: 'SCHEDULED',
        rule_version_id: 'rule-core-0-1-0',
        description: 'Descricao atualizada via PATCH',
      }),
    });
    assert.equal(validPatch.status, 200);
    assert.equal(validPatch.body.data.name, 'Competicao P3 Atualizada');
    assert.equal(validPatch.body.data.status, 'SCHEDULED');
    assert.equal(validPatch.body.data.rule_version_id, 'rule-core-0-1-0');
    assert.equal(validPatch.body.data.code, 'CMP-P3-01');
  });

  it('P4: rejeita code e year imutaveis no PATCH de temporadas e persiste campos editaveis', async () => {
    const season = await api('/seasons', {
      method: 'POST',
      body: JSON.stringify({
        code: 'S2028',
        name: 'Temporada 2028 Original',
        year: 2028,
        status: 'PLANNED',
      }),
    });
    assert.equal(season.status, 201);
    const seasonId = season.body.data.id;

    for (const payload of [{ code: 'S2099' }, { year: 2099 }]) {
      const bad = await api(`/seasons/${seasonId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
    }

    const dbUnchanged = db
      .prepare('SELECT code, year, name FROM seasons WHERE id = ?')
      .get(seasonId) as { code: string; year: number; name: string };
    assert.equal(dbUnchanged.code, 'S2028');
    assert.equal(dbUnchanged.year, 2028);
    assert.equal(dbUnchanged.name, 'Temporada 2028 Original');

    const ok = await api(`/seasons/${seasonId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Temporada 2028 Revisada',
        status: 'ACTIVE',
        start_date: '2028-02-01',
        end_date: '2028-11-30',
        notes: 'Calendario aprovado',
      }),
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.name, 'Temporada 2028 Revisada');
    assert.equal(ok.body.data.status, 'ACTIVE');
    assert.equal(ok.body.data.start_date, '2028-02-01');
    assert.equal(ok.body.data.notes, 'Calendario aprovado');
    assert.equal(ok.body.data.code, 'S2028');
    assert.equal(ok.body.data.year, 2028);
  });

  it('P5: retorna 404 semantico para FKs inexistentes e grava IDs canonicos em ratings-stats', async () => {
    const defCountBefore = (db.prepare('SELECT COUNT(*) AS c FROM rating_definitions').get() as { c: number }).c;
    const snapCountBefore = (db.prepare('SELECT COUNT(*) AS c FROM rating_snapshots').get() as { c: number }).c;
    const statCountBefore = (db.prepare('SELECT COUNT(*) AS c FROM stat_records').get() as { c: number }).c;

    // rating_definitions: invalid modality_id and rule_version_id -> 404
    const badDefMod = await api('/ratings-stats/ratings/definitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'RDEF-BAD-MOD',
        name: 'Rating Mod Inexistente',
        modality_id: 'mod-inexistente',
        scope: 'TEAM',
      }),
    });
    assert.equal(badDefMod.status, 404);
    assert.equal(badDefMod.body.error.code, 'MODALITY_NOT_FOUND');

    const badDefRule = await api('/ratings-stats/ratings/definitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'RDEF-BAD-RULE',
        name: 'Rating Regra Inexistente',
        modality_id: 'MOD-01',
        rule_version_id: 'rule-inexistente',
        scope: 'TEAM',
      }),
    });
    assert.equal(badDefRule.status, 404);
    assert.equal(badDefRule.body.error.code, 'RULE_VERSION_NOT_FOUND');
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS c FROM rating_definitions').get() as { c: number }).c,
      defCountBefore
    );

    // rating_definitions: valid references passed by code resolve to canonical IDs
    const okDef = await api('/ratings-stats/ratings/definitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'RDEF-P5-OK',
        name: 'Rating P5 Valido',
        modality_id: 'MOD-01',
        rule_version_id: 'CORE-RULES-0.1.0',
        scope: 'TEAM',
        scale_min: 0,
        scale_max: 100,
      }),
    });
    assert.equal(okDef.status, 201);
    assert.equal(okDef.body.data.modality_id, 'mod-01');
    assert.equal(okDef.body.data.rule_version_id, 'rule-core-0-1-0');

    // rating_snapshots: invalid season_id and modality_id -> 404
    const badSnapSeason = await api('/ratings-stats/ratings/snapshots', {
      method: 'POST',
      body: JSON.stringify({
        definition_id: okDef.body.data.id,
        entity_type: 'TEAM',
        entity_id: 'team-01',
        season_id: 'season-inexistente',
        value: 80,
      }),
    });
    assert.equal(badSnapSeason.status, 404);
    assert.equal(badSnapSeason.body.error.code, 'SEASON_NOT_FOUND');

    const badSnapMod = await api('/ratings-stats/ratings/snapshots', {
      method: 'POST',
      body: JSON.stringify({
        definition_id: okDef.body.data.id,
        entity_type: 'TEAM',
        entity_id: 'team-01',
        season_id: 'S2027',
        modality_id: 'mod-inexistente',
        value: 80,
      }),
    });
    assert.equal(badSnapMod.status, 404);
    assert.equal(badSnapMod.body.error.code, 'MODALITY_NOT_FOUND');
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS c FROM rating_snapshots').get() as { c: number }).c,
      snapCountBefore
    );

    const okSnap = await api('/ratings-stats/ratings/snapshots', {
      method: 'POST',
      body: JSON.stringify({
        definition_id: okDef.body.data.id,
        entity_type: 'TEAM',
        entity_id: 'team-01',
        season_id: 'S2027',
        modality_id: 'MOD-01',
        value: 85,
      }),
    });
    assert.equal(okSnap.status, 201);
    assert.equal(okSnap.body.data.season_id, 'season-2027');
    assert.equal(okSnap.body.data.modality_id, 'mod-01');

    // stat_records: invalid match_id and season_id -> 404
    const statDef = await api('/ratings-stats/stats/definitions', {
      method: 'POST',
      body: JSON.stringify({
        code: 'STAT-P5',
        name: 'Metrica P5',
        modality_id: 'MOD-01',
        entity_scope: 'TEAM',
        unit: 'pts',
      }),
    });
    assert.equal(statDef.status, 201);

    const badStatMatch = await api('/ratings-stats/stats/records', {
      method: 'POST',
      body: JSON.stringify({
        metric_definition_id: statDef.body.data.id,
        match_id: 'match-inexistente',
        entity_type: 'TEAM',
        entity_id: 'team-01',
        value_numeric: 10,
      }),
    });
    assert.equal(badStatMatch.status, 404);
    assert.equal(badStatMatch.body.error.code, 'MATCH_NOT_FOUND');

    const badStatSeason = await api('/ratings-stats/stats/records', {
      method: 'POST',
      body: JSON.stringify({
        metric_definition_id: statDef.body.data.id,
        season_id: 'season-inexistente',
        entity_type: 'TEAM',
        entity_id: 'team-01',
        value_numeric: 10,
      }),
    });
    assert.equal(badStatSeason.status, 404);
    assert.equal(badStatSeason.body.error.code, 'SEASON_NOT_FOUND');
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS c FROM stat_records').get() as { c: number }).c,
      statCountBefore
    );

    const existingMatch = db.prepare('SELECT id, match_code FROM matches LIMIT 1').get() as {
      id: string;
      match_code: string;
    };
    const okStat = await api('/ratings-stats/stats/records', {
      method: 'POST',
      body: JSON.stringify({
        metric_definition_id: statDef.body.data.id,
        match_id: existingMatch.match_code,
        season_id: 'S2027',
        entity_type: 'TEAM',
        entity_id: 'team-01',
        value_numeric: 12,
      }),
    });
    assert.equal(okStat.status, 201);
    assert.equal(okStat.body.data.match_id, existingMatch.id);
    assert.equal(okStat.body.data.season_id, 'season-2027');
  });
});
