import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CORE_INTEGRATION_CONFIG,
  CoreIntegrationDisabledError,
  assertCoreRequestAllowed,
  hasGameSourceSignal,
} from '../src/core/integrationConfig';
import { coreServices } from '../src/core/services';
import {
  CoreHealthSchema,
  CoreModalitySchema,
  CorePersonDetailSchema,
  CoreTeamSchema,
  CoreGameIsolationResponseSchema,
  normalizeSqliteFlag,
} from '../src/core/validators';
import { KNOWN_STATIC_ROUTES, matchLeagueRoute } from '../src/league/router';
import { LEAGUE_NAV_ITEMS } from '../src/league/navigation';
import { COMPETITION_IDENTITIES, KNIGHT_LEAGUE_LOGO_URL } from '../src/league/competitions';

const ROOT = process.cwd();

test('CORE_INTEGRATION_CONFIG permanece explicitamente desativado e imutavel', () => {
  assert.equal(CORE_INTEGRATION_CONFIG.baseUrl, null);
  assert.equal(CORE_INTEGRATION_CONFIG.integrationEnabled, false);
  assert.equal(CORE_INTEGRATION_CONFIG.readOperationsEnabled, false);
  assert.equal(CORE_INTEGRATION_CONFIG.writeOperationsEnabled, false);
  assert.equal(CORE_INTEGRATION_CONFIG.allowGameWritesToOfficialDomains, false);
  assert.equal(Object.isFrozen(CORE_INTEGRATION_CONFIG), true);
});

test('Nenhuma chamada fetch real ocorre ao invocar servicos Core com integracao desativada', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    throw new Error('fetch nao deve ser chamado enquanto a integracao estiver desativada');
  }) as typeof fetch;

  try {
    const calls: Array<() => Promise<unknown>> = [
      () => coreServices.health.get(),
      () => coreServices.modalities.list(),
      () => coreServices.modalities.get('mod-1'),
      () => coreServices.teams.list(),
      () => coreServices.teams.get('team-1'),
      () => coreServices.people.get('person-1'),
      () => coreServices.athletes.list(),
      () => coreServices.athletes.get('ath-1'),
      () => coreServices.rosters.list(),
      () => coreServices.draft.getByYear(2027),
      () => coreServices.seasons.list(),
      () => coreServices.competitions.list(),
      () => coreServices.matches.list(),
      () => coreServices.ratingsStats.listRatingDefinitions(),
      () => coreServices.ratingsStats.listStatDefinitions(),
      () => coreServices.rules.list(),
      () => coreServices.gameIsolation.list(),
    ];

    for (const invoke of calls) {
      await assert.rejects(invoke, (err: unknown) => {
        assert.ok(err instanceof CoreIntegrationDisabledError);
        assert.equal(err.reason, 'INTEGRATION_DISABLED');
        return true;
      });
    }

    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('assertCoreRequestAllowed bloqueia escritas e origens Knight League Game em dominios oficiais', () => {
  assert.equal(hasGameSourceSignal({ 'X-Source-System': 'KNIGHT_LEAGUE_GAME' }), true);
  assert.equal(hasGameSourceSignal({ 'x-origin-system': 'game_simulation_v2' }), true);
  assert.equal(hasGameSourceSignal({ 'X-Source-System': 'OFFICIAL_PORTAL' }), false);

  const readOnlyConfig = {
    baseUrl: 'https://api.example.invalid/api/v1',
    integrationEnabled: true,
    readOperationsEnabled: true,
    writeOperationsEnabled: false,
    timeoutMs: 5000,
    allowGameWritesToOfficialDomains: false,
  };

  assert.doesNotThrow(() => assertCoreRequestAllowed('GET', '/teams', readOnlyConfig));

  for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
    assert.throws(
      () => assertCoreRequestAllowed(method, '/teams', readOnlyConfig),
      (err: unknown) => {
        assert.ok(err instanceof CoreIntegrationDisabledError);
        assert.equal(err.reason, 'WRITE_DISABLED');
        return true;
      },
    );
  }

  assert.throws(
    () =>
      assertCoreRequestAllowed('GET', '/matches', readOnlyConfig, {
        'X-Source-System': 'KNIGHT_LEAGUE_GAME',
      }),
    (err: unknown) => {
      assert.ok(err instanceof CoreIntegrationDisabledError);
      assert.equal(err.reason, 'GAME_SOURCE_FORBIDDEN');
      return true;
    },
  );

  // Dominio de isolamento permanece permitido para consulta apenas quando habilitado
  assert.doesNotThrow(() =>
    assertCoreRequestAllowed('GET', '/game-isolation/records', readOnlyConfig, {
      'X-Source-System': 'KNIGHT_LEAGUE_GAME',
    }),
  );

  // Mesmo habilitado, sem baseUrl falha com MISSING_BASE_URL
  assert.throws(
    () =>
      assertCoreRequestAllowed('GET', '/health', {
        ...readOnlyConfig,
        baseUrl: null,
      }),
    (err: unknown) => {
      assert.ok(err instanceof CoreIntegrationDisabledError);
      assert.equal(err.reason, 'MISSING_BASE_URL');
      return true;
    },
  );
});

test('Validadores Zod refletem contratos OpenAPI 3.0.3 incluindo excecoes 0|1 (C07)', () => {
  assert.equal(normalizeSqliteFlag(0), false);
  assert.equal(normalizeSqliteFlag(1), true);
  assert.equal(normalizeSqliteFlag(false), false);
  assert.equal(normalizeSqliteFlag(true), true);

  const healthPayload = {
    service: 'knight-league-core',
    schemaVersion: '1.0.0',
    databaseEngine: 'sqlite',
    status: 'ok',
    timestamp: '2026-12-24T12:00:00.000Z',
    guards: {
      simulationEnginesImplemented: false,
      gameResultsCanOverwriteOfficial: false,
      pendingRegulationsLocked: true,
      blockedGameWriteAttempts: 0,
    },
    counts: { teams: 48, modalities: 12 },
  };
  assert.equal(CoreHealthSchema.safeParse(healthPayload).success, true);
  assert.equal(CoreHealthSchema.safeParse({ ...healthPayload, guards: {} }).success, false);

  const modalityPayload = {
    id: 'mod-01',
    code: 'KL-MOD-01',
    name: 'Modalidade Teste',
    slug: 'modalidade-teste',
    category: 'SPORTS',
    description: null,
    match_format_type: 'CUSTOM_PENDING',
    match_format_schema_json: null,
    match_format_schema: null,
    roster_min_size: null,
    roster_max_size: null,
    regulation_status: 'PENDING',
    engine_status: 'NOT_IMPLEMENTED',
    active_rule_version_id: null,
    is_provisional: true,
    display_order: 1,
    created_at: '2026-12-24T12:00:00.000Z',
    updated_at: '2026-12-24T12:00:00.000Z',
  };
  assert.equal(CoreModalitySchema.safeParse(modalityPayload).success, true);
  assert.equal(
    CoreModalitySchema.safeParse({ ...modalityPayload, regulation_status: 'INVALID_ENUM' }).success,
    false,
  );

  const teamPayload = {
    id: 'team-01',
    code: 'KL-T01',
    name: 'Equipe Teste',
    short_name: 'T01',
    slug: 'equipe-teste',
    city: null,
    country: null,
    founded_year: null,
    status: 'PENDING_SETUP',
    is_official: true,
    is_provisional: true,
    official_order: 1,
    notes: null,
    metadata_json: null,
    metadata: null,
    created_at: '2026-12-24T12:00:00.000Z',
    updated_at: '2026-12-24T12:00:00.000Z',
  };
  assert.equal(CoreTeamSchema.safeParse(teamPayload).success, true);

  const personDetailPayload = {
    id: 'person-01',
    person_code: 'P001',
    full_name: 'Pessoa Teste',
    display_name: 'Pessoa',
    birth_date: null,
    nationality: null,
    document_code: null,
    status: 'ACTIVE',
    is_provisional: true,
    metadata_json: null,
    metadata: null,
    created_at: '2026-12-24T12:00:00.000Z',
    updated_at: '2026-12-24T12:00:00.000Z',
    athlete_profile: {
      id: 'ath-01',
      person_id: 'person-01',
      athlete_code: 'A001',
      status: 'DRAFT_PROSPECT',
      draft_eligible: 1,
      draft_year: 2027,
      dominant_hand_or_side: null,
      bio_notes: null,
      created_at: '2026-12-24T12:00:00.000Z',
      updated_at: '2026-12-24T12:00:00.000Z',
    },
    presidencies: [
      {
        id: 'pres-01',
        team_id: 'team-01',
        person_id: 'person-01',
        role_title: 'Presidente',
        term_start: '2026-01-01',
        term_end: null,
        is_current: 0,
        notes: null,
        created_at: '2026-12-24T12:00:00.000Z',
        updated_at: '2026-12-24T12:00:00.000Z',
        team_code: 'KL-T01',
        team_name: 'Equipe Teste',
      },
    ],
  };
  assert.equal(CorePersonDetailSchema.safeParse(personDetailPayload).success, true);
  // C07: athlete_profile.draft_eligible e presidencies[].is_current chegam como 0|1 (nao boolean)
  assert.equal(
    CorePersonDetailSchema.safeParse({
      ...personDetailPayload,
      athlete_profile: { ...personDetailPayload.athlete_profile, draft_eligible: true },
    }).success,
    false,
  );

  const isolationPayload = {
    policy: {
      officialWriteAllowed: false,
      isolationMode: 'STRICT',
      description: 'Isolamento ativo',
    },
    data: [],
    blockedAttempts: [],
  };
  assert.equal(CoreGameIsolationResponseSchema.safeParse(isolationPayload).success, true);
});

test('Roteador resolve todas as 18 rotas oficiais e fallback 404', () => {
  assert.equal(KNOWN_STATIC_ROUTES.length, 16);
  for (const route of KNOWN_STATIC_ROUTES) {
    const matched = matchLeagueRoute(route);
    assert.notEqual(matched.routeId, 'not-found', `Rota estatica falhou: ${route}`);
  }

  const teamDetail = matchLeagueRoute('/equipes/team-01');
  assert.equal(teamDetail.routeId, 'team-detail');
  assert.equal(teamDetail.params.id, 'team-01');

  const athleteDetail = matchLeagueRoute('/atletas/ath-01');
  assert.equal(athleteDetail.routeId, 'athlete-detail');
  assert.equal(athleteDetail.params.id, 'ath-01');

  const trailingSlash = matchLeagueRoute('/competicoes/the-crown/');
  assert.equal(trailingSlash.routeId, 'competition-the-crown');

  const unknown = matchLeagueRoute('/rota-desconhecida');
  assert.equal(unknown.routeId, 'not-found');
});

test('Navegacao possui exatamente 13 secoes e 3 identidades competitivas isoladas', () => {
  assert.equal(LEAGUE_NAV_ITEMS.length, 13);
  assert.deepEqual(
    COMPETITION_IDENTITIES.map((c) => c.id),
    ['qualifier', 'major', 'the-crown'],
  );
  assert.equal(KNIGHT_LEAGUE_LOGO_URL, '/assets/knight-league/knight-league-logo.png');
});

test('Todos os 10 PNGs oficiais, favicon e 5 documentos obrigatorios existem em disco', () => {
  const requiredAssets = [
    'public/favicon.png',
    'public/assets/knight-league/knight-league-logo.png',
    'public/assets/knight-league/qualifier_fundo.png',
    'public/assets/knight-league/qualifier_horizontal.png',
    'public/assets/knight-league/qualifier_trophy.png',
    'public/assets/knight-league/major_fundo.png',
    'public/assets/knight-league/major_horizontal.png',
    'public/assets/knight-league/major_trophy.png',
    'public/assets/knight-league/the_crown_fundo.png',
    'public/assets/knight-league/the_crown_horizontal.png',
    'public/assets/knight-league/the_crown_trophy.png',
  ];

  for (const rel of requiredAssets) {
    const abs = path.join(ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `Asset ausente: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 0, `Asset vazio: ${rel}`);
  }

  const requiredDocs = [
    'docs/FRONTEND_INVENTORY.md',
    'docs/FRONTEND_RECONSTRUCTION_REPORT.md',
    'docs/FRONTEND_COMPONENTS.md',
    'docs/FRONTEND_ROUTES.md',
    'docs/FRONTEND_INTEGRATION_PREPARATION.md',
  ];

  for (const rel of requiredDocs) {
    const abs = path.join(ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `Documento ausente: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 100, `Documento vazio ou curto demais: ${rel}`);
  }
});

test('Frontend reconstruido (src/league, src/core, src/App.tsx) nao possui chamadas diretas a /api/v1 ou src/lib/api', () => {
  function walk(dir: string): string[] {
    const results: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...walk(full));
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        results.push(full);
      }
    }
    return results;
  }

  const files = [
    ...walk(path.join(ROOT, 'src/league')),
    ...walk(path.join(ROOT, 'src/core')),
    path.join(ROOT, 'src/App.tsx'),
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(content.includes('/api/v1'), false, `Referencia a /api/v1 encontrada em ${rel}`);
    assert.equal(content.includes('lib/api'), false, `Import de lib/api encontrado em ${rel}`);
  }

  const leagueFiles = [...walk(path.join(ROOT, 'src/league')), path.join(ROOT, 'src/App.tsx')];
  for (const file of leagueFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(/\bfetch\s*\(/.test(content), false, `Chamada fetch() encontrada na UI em ${rel}`);
  }
});
