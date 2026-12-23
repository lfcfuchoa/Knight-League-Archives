import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.ts';
import { openDatabase, type KnightDb } from '../server/db/connection.ts';
import { initializeSchema } from '../server/db/schema.ts';
import { seedInitialData } from '../server/db/seed.ts';

let db: KnightDb;
let server: http.Server;
let baseUrl: string;

async function api(path: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Actor': 'automated_test',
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

  const app = createApp(db);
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
});
