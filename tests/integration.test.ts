import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { createApp } from '../server/app.ts';
import { openDatabase, type KnightDb } from '../server/db/connection.ts';
import { initializeSchema } from '../server/db/schema.ts';
import { seedInitialData } from '../server/db/seed.ts';
import {
  CORE_INTEGRATION_CONFIG,
  CoreApiError,
  CoreIntegrationDisabledError,
  type CoreIntegrationConfig,
} from '../src/core/integrationConfig';
import {
  UnconfiguredClientAuthAdapter,
  createInMemoryClientAuthAdapter,
} from '../src/core/authAdapter';
import {
  createCoreClient,
  createMockCoreClient,
  createRealCoreClient,
  defaultCoreClient,
} from '../src/core/clients';
import { coreServices, createCoreServices } from '../src/core/services';
import {
  CoreContractError,
  OfficialDomainIsolationError,
  assertOfficialDataSource,
  mapErrorToIntegrationState,
  toLegacyQueryState,
  type IntegrationState,
  type IntegrationStatus,
} from '../src/core/states';
import {
  createBufferedEventLogger,
  sanitizePathForLog,
  sanitizeTechnicalMetadata,
} from '../src/core/telemetry';
import { CoreHealthMinimalSchema, CoreHealthSchema } from '../src/core/validators';
import { DataStatePanel } from '../src/league/components/LeaguePage';
import { createEphemeralTestAuth } from './_authHelper.ts';

const NOW_ISO = '2026-12-24T12:00:00.000Z';

const VALID_MODALITY = {
  id: 'mod-1',
  code: 'MOD-01',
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
  created_at: NOW_ISO,
  updated_at: NOW_ISO,
};

const VALID_TEAM = {
  id: 'team-1',
  code: 'T01',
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
  created_at: NOW_ISO,
  updated_at: NOW_ISO,
};

const VALID_HEALTH_FULL = {
  service: 'knight-league-core',
  schemaVersion: '1.0.1-security-triggers',
  databaseEngine: 'sqlite',
  status: 'ok',
  timestamp: NOW_ISO,
  guards: {
    simulationEnginesImplemented: false,
    gameResultsCanOverwriteOfficial: false,
    pendingRegulationsLocked: true,
    blockedGameWriteAttempts: 0,
  },
  counts: { teams: 48, modalities: 12 },
};

const ALL_16_FIXTURES = {
  'GET /health': { payload: VALID_HEALTH_FULL },
  'GET /modalities': { payload: { data: [VALID_MODALITY], total: 1 } },
  'GET /modalities/mod-1': { payload: { data: VALID_MODALITY } },
  'GET /teams': { payload: { data: [VALID_TEAM], total: 1 } },
  'GET /teams/team-1': { payload: { data: VALID_TEAM } },
  'GET /people/person-1': {
    payload: {
      data: {
        id: 'person-1',
        person_code: 'P-01',
        full_name: 'Pessoa Teste',
        display_name: 'Pessoa',
        birth_date: null,
        nationality: null,
        document_code: null,
        status: 'ACTIVE',
        is_provisional: true,
        metadata_json: null,
        metadata: null,
        created_at: NOW_ISO,
        updated_at: NOW_ISO,
        athlete_profile: {
          id: 'ath-1',
          person_id: 'person-1',
          athlete_code: 'A-01',
          status: 'DRAFT_PROSPECT',
          draft_eligible: 1, // C07: 0|1 bruto do SQLite
          draft_year: 2027,
          dominant_hand_or_side: null,
          bio_notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
        },
        presidencies: [
          {
            id: 'pres-1',
            team_id: 'team-1',
            person_id: 'person-1',
            role_title: 'Presidente',
            term_start: '2026-01-01',
            term_end: null,
            is_current: 0, // C07: 0|1 bruto do SQLite
            notes: null,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
            team_code: 'T01',
            team_name: 'Equipe Teste',
          },
        ],
      },
    },
  },
  'GET /athletes': {
    payload: {
      data: [
        {
          id: 'ath-1',
          person_id: 'person-1',
          athlete_code: 'A-01',
          status: 'DRAFT_PROSPECT',
          draft_eligible: true,
          draft_year: 2027,
          dominant_hand_or_side: null,
          bio_notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          person_code: 'P-01',
          full_name: 'Atleta Teste',
          display_name: 'Atleta',
          birth_date: null,
          nationality: null,
          active_rosters_count: 0,
        },
      ],
      total: 1,
    },
  },
  'GET /athletes/ath-1': {
    payload: {
      data: {
        id: 'ath-1',
        person_id: 'person-1',
        athlete_code: 'A-01',
        status: 'CONTRACTED',
        draft_eligible: false,
        draft_year: null,
        dominant_hand_or_side: null,
        bio_notes: null,
        created_at: NOW_ISO,
        updated_at: NOW_ISO,
        person_code: 'P-01',
        full_name: 'Atleta Teste',
        display_name: 'Atleta',
        birth_date: null,
        nationality: null,
        person_status: 'ACTIVE',
        roster_history: [
          {
            id: 're-1',
            roster_id: 'ros-1',
            athlete_id: 'ath-1',
            primary_position_id: null,
            secondary_position_id: null,
            jersey_number: 10,
            squad_role: 'STARTER',
            joined_at: NOW_ISO,
            left_at: null,
            is_active: 1, // C07: 0|1 bruto do SQLite
            notes: null,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
            roster_name: 'Elenco 2027',
            team_code: 'T01',
            team_name: 'Equipe Teste',
            modality_code: 'MOD-01',
            modality_name: 'Modalidade Teste',
            season_year: 2027,
            primary_position_name: null,
            primary_position_abbr: null,
          },
        ],
        rating_snapshots: [],
      },
    },
  },
  'GET /rosters': {
    payload: {
      data: [
        {
          id: 'ros-1',
          code: 'ROS-01',
          team_id: 'team-1',
          modality_id: 'mod-1',
          season_id: 'sea-1',
          name: 'Elenco 2027',
          status: 'DRAFT',
          min_athletes: null,
          max_athletes: null,
          notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          team_code: 'T01',
          team_name: 'Equipe Teste',
          team_short_name: 'T01',
          modality_code: 'MOD-01',
          modality_name: 'Modalidade Teste',
          season_code: 'S2027',
          season_name: 'Temporada 2027',
          season_year: 2027,
          active_athletes_count: 0,
        },
      ],
      total: 1,
    },
  },
  'GET /draft/2027': {
    payload: {
      data: {
        event: {
          id: 'drf-2027',
          code: 'DRAFT-2027',
          year: 2027,
          name: 'Draft 2027',
          status: 'PLANNED',
          rounds_count: null,
          modality_id: null,
          rule_version_id: null,
          scheduled_date: null,
          notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
        },
        picks: [],
        total_picks: 0,
      },
    },
  },
  'GET /seasons': {
    payload: {
      data: [
        {
          id: 'sea-1',
          code: 'S2027',
          name: 'Temporada 2027',
          year: 2027,
          status: 'PLANNED',
          start_date: null,
          end_date: null,
          notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          competitions_count: 0,
          rosters_count: 1,
        },
      ],
      total: 1,
    },
  },
  'GET /competitions': {
    payload: {
      data: [
        {
          id: 'comp-1',
          code: 'COMP-01',
          name: 'Competicao Teste',
          modality_id: 'mod-1',
          season_id: 'sea-1',
          rule_version_id: null,
          format_type: 'PENDING_REGULATION',
          status: 'PENDING_REGULATION',
          data_origin: 'OFFICIAL_REGISTRY',
          description: null,
          start_date: null,
          end_date: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          modality_code: 'MOD-01',
          modality_name: 'Modalidade Teste',
          modality_match_format: 'CUSTOM_PENDING',
          season_code: 'S2027',
          season_name: 'Temporada 2027',
          season_year: 2027,
          rule_version_tag: null,
          stages_count: 0,
          matches_count: 0,
        },
      ],
      total: 1,
    },
  },
  'GET /matches': {
    payload: {
      data: [
        {
          id: 'm-1',
          match_code: 'M-001',
          competition_id: 'comp-1',
          stage_id: 'st-1',
          group_id: null,
          modality_id: 'mod-1',
          rule_version_id: null,
          round_label: null,
          venue: null,
          scheduled_at: null,
          status: 'SCHEDULED',
          match_format_type: 'CUSTOM_PENDING',
          result_payload_json: null,
          result_payload: null,
          official_winner_team_id: null,
          data_source: 'OFFICIAL_MANUAL',
          is_official: true,
          notes: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          competition_code: 'COMP-01',
          competition_name: 'Competicao Teste',
          stage_name: 'Fase 1',
          group_name: null,
          modality_code: 'MOD-01',
          modality_name: 'Modalidade Teste',
          participants: [],
        },
      ],
      total: 1,
    },
  },
  'GET /ratings-stats/ratings/definitions': {
    payload: {
      data: [
        {
          id: 'rdef-1',
          code: 'RAT-01',
          name: 'Rating Base',
          modality_id: null,
          scope: 'TEAM',
          scale_min: null,
          scale_max: null,
          formula_status: 'PENDING_DEFINITION',
          rule_version_id: null,
          description: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          modality_code: null,
          modality_name: null,
          snapshots_count: 0,
        },
      ],
      total: 1,
    },
  },
  'GET /ratings-stats/stats/definitions': {
    payload: {
      data: [
        {
          id: 'sdef-1',
          code: 'STAT-01',
          name: 'Stat Base',
          modality_id: 'mod-1',
          entity_scope: 'MATCH_PARTICIPANT',
          unit: 'pts',
          data_type: 'INTEGER',
          aggregation_type: 'SUM',
          status: 'PENDING_DEFINITION',
          description: null,
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          modality_code: 'MOD-01',
          modality_name: 'Modalidade Teste',
          records_count: 0,
        },
      ],
      total: 1,
    },
  },
  'GET /rules': {
    payload: {
      data: [
        {
          id: 'rule-1',
          code: 'R-001',
          modality_id: null,
          competition_id: null,
          version_tag: '0.1-pending',
          title: 'Regra Pendente',
          summary: null,
          status: 'PENDING',
          effective_from: null,
          effective_to: null,
          rules_payload_json: null,
          rules_payload: null,
          is_locked: true,
          supersedes_version_id: null,
          created_by: 'system',
          created_at: NOW_ISO,
          updated_at: NOW_ISO,
          modality_code: null,
          modality_name: null,
        },
      ],
      total: 1,
    },
  },
  'GET /game-isolation/records': {
    payload: {
      policy: {
        officialWriteAllowed: false,
        isolationMode: 'STRICT',
        description: 'Isolamento ativo',
      },
      data: [],
      blockedAttempts: [],
    },
  },
} as const;

const HTTPS_READ_ONLY_CONFIG: CoreIntegrationConfig = Object.freeze({
  baseUrl: 'https://core.example.invalid/api/v1',
  integrationEnabled: true,
  readOperationsEnabled: true,
  writeOperationsEnabled: false,
  timeoutMs: 5000,
  allowGameWritesToOfficialDomains: false,
});

async function listen(app: ReturnType<typeof createApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Porta invalida');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('Missao 02.8-B — Adaptadores de Cliente e Travas Estruturais', () => {
  it('defaultCoreClient e DISABLED, bloqueia sem rede e nunca faz fallback para mock', async () => {
    assert.equal(defaultCoreClient.mode, 'DISABLED');
    assert.equal(defaultCoreClient.dataSource, null);
    assert.equal(CORE_INTEGRATION_CONFIG.baseUrl, null);
    assert.equal(CORE_INTEGRATION_CONFIG.integrationEnabled, false);
    assert.equal(CORE_INTEGRATION_CONFIG.readOperationsEnabled, false);
    assert.equal(CORE_INTEGRATION_CONFIG.writeOperationsEnabled, false);
    assert.equal(CORE_INTEGRATION_CONFIG.allowGameWritesToOfficialDomains, false);

    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      throw new Error('fetch nao permitido');
    }) as typeof fetch;

    try {
      await assert.rejects(
        () => coreServices.teams.list(),
        (err: unknown) => {
          assert.ok(err instanceof CoreIntegrationDisabledError);
          assert.equal(err.reason, 'INTEGRATION_DISABLED');
          return true;
        },
      );
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('RealCoreClient exige activationAuthorized, HTTPS, config completa e authAdapter configurado', async () => {
    let fetchCalls = 0;
    const spyFetch: typeof fetch = async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ data: [], total: 0 }), { status: 200 });
    };

    const auth = createInMemoryClientAuthAdapter({
      initialToken: 'synthetic-ephemeral-token',
      initialIdentity: { subject: 'reader-1', system: 'OFFICIAL_PORTAL' },
    });

    // Travado por padrao mesmo com config habilitada e auth em memoria
    const locked = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: auth,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => locked.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'INTEGRATION_DISABLED',
    );

    // Rejeita HTTP inseguro mesmo com activationAuthorized = true
    const insecure = createRealCoreClient({
      config: { ...HTTPS_READ_ONLY_CONFIG, baseUrl: 'http://core.example.invalid/api/v1' },
      authAdapter: auth,
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => insecure.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'INTEGRATION_DISABLED',
    );

    // Rejeita baseUrl ausente
    const noUrl = createRealCoreClient({
      config: { ...HTTPS_READ_ONLY_CONFIG, baseUrl: null },
      authAdapter: auth,
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => noUrl.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'MISSING_BASE_URL',
    );

    // Rejeita authAdapter nao configurado
    const noAuth = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: new UnconfiguredClientAuthAdapter(),
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => noAuth.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'INTEGRATION_DISABLED',
    );

    // Rejeita escrita quando writeOperationsEnabled = false e leitura quando readOperationsEnabled = false
    const readOnly = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: auth,
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => readOnly.request({ method: 'POST', path: '/teams', body: {} }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'WRITE_DISABLED',
    );

    const noRead = createRealCoreClient({
      config: { ...HTTPS_READ_ONLY_CONFIG, readOperationsEnabled: false },
      authAdapter: auth,
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => noRead.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'READ_DISABLED',
    );

    assert.equal(fetchCalls, 0);
  });

  it('MockCoreClient bloqueia producao, exige opt-in explicito, rotula MOCK_TEST e bloqueia escritas', async () => {
    assert.throws(
      () => createMockCoreClient({ environment: 'production', allowMockMode: true }),
      (e: unknown) => e instanceof OfficialDomainIsolationError && e.code === 'MOCK_FORBIDDEN_IN_PRODUCTION',
    );

    assert.throws(
      () => createMockCoreClient({ environment: 'test', allowMockMode: false }),
      (e: unknown) => e instanceof OfficialDomainIsolationError && e.code === 'MOCK_MODE_NOT_AUTHORIZED',
    );

    assert.throws(
      () => createCoreClient('MOCK_TEST'),
      (e: unknown) => e instanceof OfficialDomainIsolationError && e.code === 'MOCK_MODE_NOT_AUTHORIZED',
    );

    const mock = createMockCoreClient({
      environment: 'test',
      allowMockMode: true,
      fixtures: ALL_16_FIXTURES,
    });
    assert.equal(mock.mode, 'MOCK_TEST');
    assert.equal(mock.dataSource, 'MOCK_TEST');

    const res = (await mock.request({ method: 'GET', path: '/teams' })) as Record<string, unknown>;
    assert.equal(res.dataSource, 'MOCK_TEST');

    await assert.rejects(
      () => mock.request({ method: 'POST', path: '/teams', body: {} }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'WRITE_DISABLED',
    );
  });
});

describe('Missao 02.8-B — Contratos Zod e Delta 02.6 vs 02.8-A', () => {
  it('valida todos os 17 servicos de leitura com fixtures aderentes (incluindo C07 0|1)', async () => {
    const mock = createMockCoreClient({
      environment: 'test',
      allowMockMode: true,
      fixtures: ALL_16_FIXTURES,
    });
    const svc = createCoreServices(mock);

    const results = [
      await svc.health.get(),
      await svc.modalities.list(),
      await svc.modalities.get('mod-1'),
      await svc.teams.list(),
      await svc.teams.get('team-1'),
      await svc.people.get('person-1'),
      await svc.athletes.list(),
      await svc.athletes.get('ath-1'),
      await svc.rosters.list(),
      await svc.draft.getByYear(2027),
      await svc.seasons.list(),
      await svc.competitions.list(),
      await svc.matches.list(),
      await svc.ratingsStats.listRatingDefinitions(),
      await svc.ratingsStats.listStatDefinitions(),
      await svc.rules.list(),
      await svc.gameIsolation.list(),
    ];

    assert.equal(results.length, 17);
    for (const r of results) {
      assert.equal((r as unknown as Record<string, unknown>).dataSource, 'MOCK_TEST');
    }

    // C07: campos brutos 0|1 preservados
    const person = await svc.people.get('person-1');
    assert.equal(person.data.athlete_profile?.draft_eligible, 1);
    assert.equal(person.data.presidencies[0].is_current, 0);
    const athlete = await svc.athletes.get('ath-1');
    assert.equal(athlete.data.roster_history[0].is_active, 1);
  });

  it('rejeita payload divergente com CoreContractError mapeado para CONTRACT_ERROR', async () => {
    const mock = createMockCoreClient({
      environment: 'test',
      allowMockMode: true,
      fixtures: {
        'GET /teams': { payload: { data: [{ id: 'broken' }], total: 1 } },
      },
    });
    const svc = createCoreServices(mock);

    await assert.rejects(
      () => svc.teams.list(),
      (e: unknown) => {
        assert.ok(e instanceof CoreContractError);
        const mapped = mapErrorToIntegrationState(e);
        assert.equal(mapped.status, 'CONTRACT_ERROR');
        assert.notEqual(mapped.status, 'EMPTY');
        return true;
      },
    );

    // Delta GET /health: minimo publico (02.8-A) vs completo (02.6)
    const minimalHealth = {
      service: 'knight-league-core',
      status: 'ok',
      timestamp: NOW_ISO,
    };
    assert.equal(CoreHealthMinimalSchema.safeParse(minimalHealth).success, true);
    assert.equal(CoreHealthSchema.safeParse(minimalHealth).success, false);
    assert.equal(CoreHealthSchema.safeParse(VALID_HEALTH_FULL).success, true);
  });
});

describe('Missao 02.8-B — Adaptador de Autenticacao em Memoria e Erros HTTP', () => {
  it('UnconfiguredClientAuthAdapter e createInMemoryClientAuthAdapter seguem ciclo sem Web Storage', async () => {
    const unconf = new UnconfiguredClientAuthAdapter();
    assert.equal(unconf.isConfigured(), false);
    assert.equal(unconf.getStatus(), 'PROVIDER_UNCONFIGURED');
    assert.equal(unconf.getAccessToken(), null);
    assert.equal(unconf.getIdentity(), null);

    let now = 1000;
    const mem = createInMemoryClientAuthAdapter({ nowSeconds: () => now });
    assert.equal(mem.getStatus(), 'UNAUTHENTICATED');

    mem.setSession('tok-mem', { subject: 'u1', system: 'OFFICIAL_PORTAL', expiresAt: 1060 });
    assert.equal(mem.getStatus(), 'AUTHENTICATED');
    assert.equal(mem.getAccessToken(), 'tok-mem');

    now = 1061;
    assert.equal(mem.getStatus(), 'EXPIRED');
    assert.equal(mem.getAccessToken(), null);
    assert.equal(mem.getIdentity(), null);

    const errAdapter = createInMemoryClientAuthAdapter({ providerError: true });
    assert.equal(errAdapter.getStatus(), 'PROVIDER_ERROR');
    assert.equal(errAdapter.getAccessToken(), null);

    const authSource = fs.readFileSync(path.join(process.cwd(), 'src/core/authAdapter.ts'), 'utf8');
    const authCodeOnly = authSource.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    assert.equal(/\blocalStorage\b/.test(authCodeOnly), false);
    assert.equal(/\bsessionStorage\b/.test(authCodeOnly), false);
  });

  it('RealCoreClient bloqueia sessao ausente/expirada/erro do provedor sem chamar fetch', async () => {
    let calls = 0;
    const spyFetch: typeof fetch = async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    };

    const unauth = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: createInMemoryClientAuthAdapter(),
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => unauth.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => {
        assert.ok(e instanceof CoreApiError);
        assert.equal(e.status, 401);
        assert.equal(mapErrorToIntegrationState(e).status, 'UNAUTHORIZED');
        return true;
      },
    );

    const expired = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: createInMemoryClientAuthAdapter({
        initialToken: 'old',
        initialIdentity: { subject: 'u1', system: 'OFFICIAL_PORTAL', expiresAt: 1 },
        nowSeconds: () => 9999,
      }),
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => expired.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => e instanceof CoreApiError && e.status === 401 && e.code === 'SESSION_EXPIRED',
    );

    const provErr = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: createInMemoryClientAuthAdapter({ providerError: true }),
      activationAuthorized: true,
      fetchImpl: spyFetch,
    });
    await assert.rejects(
      () => provErr.request({ method: 'GET', path: '/teams' }),
      (e: unknown) => {
        assert.ok(e instanceof CoreApiError);
        assert.equal(e.status, 503);
        assert.equal(mapErrorToIntegrationState(e).status, 'SERVER_ERROR');
        return true;
      },
    );

    assert.equal(calls, 0);
  });
});

describe('Missao 02.8-B — 6 Cenarios de Isolamento (Campeonato vs Knight League Game)', () => {
  let db: KnightDb;
  let srv: Awaited<ReturnType<typeof listen>>;
  const testAuth = createEphemeralTestAuth({
    roleBindings: {
      official_admin: [
        'official:read',
        'official:write',
        'official:results:write',
        'official:rules:manage',
      ],
      game_service: ['game:sandbox:read', 'game:sandbox:write'],
    },
  });

  before(async () => {
    db = openDatabase(':memory:');
    initializeSchema(db);
    seedInitialData(db);
    srv = await listen(
      createApp(db, {
        authProvider: testAuth.provider,
        securityConfig: {
          roleBindings: testAuth.roleBindings,
          allowedOrigins: [],
          trustProxy: false,
          forceHttpsRedirect: false,
          enableHsts: false,
          rateLimitWindowMs: 60_000,
          rateLimitMaxRequests: 200,
          rateLimitWriteMaxRequests: 100,
        },
      }),
    );
  });

  after(async () => {
    await srv.close();
    db.close();
  });

  it('Cenario 1: sinal do Game para operacao oficial e bloqueado (cliente e servidor)', async () => {
    await assert.rejects(
      () =>
        defaultCoreClient.request({
          method: 'GET',
          path: '/matches',
          headers: { 'X-Source-System': 'KNIGHT_LEAGUE_GAME' },
        }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'GAME_SOURCE_FORBIDDEN',
    );

    const adminToken = testAuth.sign({
      sub: 'admin-1',
      system: 'OFFICIAL_ADMIN',
      roles: ['official_admin'],
    });
    const res = await fetch(`${srv.baseUrl}/teams`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Source-System': 'KNIGHT_LEAGUE_GAME',
      },
      body: JSON.stringify({ code: 'FAKE', name: 'Fake', short_name: 'FK' }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'GAME_RESULT_OVERWRITE_FORBIDDEN');
  });

  it('Cenario 2: cabecalho forjado OFFICIAL_MANUAL com principal KNIGHT_LEAGUE_GAME e bloqueado', async () => {
    const gameAuth = createInMemoryClientAuthAdapter({
      initialToken: 'tok-game',
      initialIdentity: { subject: 'game-bot', system: 'KNIGHT_LEAGUE_GAME' },
    });
    const client = createRealCoreClient({
      config: HTTPS_READ_ONLY_CONFIG,
      authAdapter: gameAuth,
      activationAuthorized: true,
      fetchImpl: async () => {
        throw new Error('nao deve chamar rede');
      },
    });
    await assert.rejects(
      () =>
        client.request({
          method: 'GET',
          path: '/teams',
          headers: { 'X-Source-System': 'OFFICIAL_MANUAL' },
        }),
      (e: unknown) => e instanceof CoreIntegrationDisabledError && e.reason === 'GAME_SOURCE_FORBIDDEN',
    );

    const gameToken = testAuth.sign({
      sub: 'game-bot',
      system: 'KNIGHT_LEAGUE_GAME',
      roles: ['official_admin'], // Mesmo com role forjada no token
    });
    const res = await fetch(`${srv.baseUrl}/teams`, {
      headers: {
        Authorization: `Bearer ${gameToken}`,
        'X-Source-System': 'OFFICIAL_MANUAL',
      },
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'GAME_SOURCE_FORBIDDEN');
  });

  it('Cenario 3: campo data_source forjado com origem Game no payload e bloqueado no servidor', async () => {
    const adminToken = testAuth.sign({
      sub: 'admin-1',
      system: 'OFFICIAL_ADMIN',
      roles: ['official_admin'],
    });
    const res = await fetch(`${srv.baseUrl}/teams`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: 'FORGED',
        name: 'Forged Team',
        short_name: 'FRG',
        data_source: 'OFFICIAL_MANUAL',
        source_system: 'KNIGHT_LEAGUE_GAME',
      }),
    });
    assert.equal(res.status, 403);
  });

  it('Cenario 4: assertOfficialDataSource rejeita MOCK_TEST em contexto oficial', () => {
    const mockState: IntegrationState<string> = {
      status: 'SUCCESS',
      data: 'sintetico',
      dataSource: 'MOCK_TEST',
    };
    assert.throws(
      () => assertOfficialDataSource(mockState),
      (e: unknown) =>
        e instanceof OfficialDomainIsolationError &&
        e.code === 'MOCK_DATA_FORBIDDEN_IN_OFFICIAL_CONTEXT',
    );

    const officialState: IntegrationState<string> = {
      status: 'SUCCESS',
      data: 'oficial',
      dataSource: 'OFFICIAL_CORE',
    };
    assert.doesNotThrow(() => assertOfficialDataSource(officialState));
  });

  it('Cenario 5: mistura de dado oficial e sintetico e bloqueada por origem explicita', async () => {
    const mock = createMockCoreClient({
      environment: 'test',
      allowMockMode: true,
      fixtures: { 'GET /teams': { payload: { data: [VALID_TEAM], total: 1 } } },
    });
    const synthetic = (await mock.request({ method: 'GET', path: '/teams' })) as {
      dataSource?: string;
    };
    assert.equal(synthetic.dataSource, 'MOCK_TEST');
    assert.throws(
      () =>
        assertOfficialDataSource({
          status: 'SUCCESS',
          data: synthetic,
          dataSource: synthetic.dataSource as 'MOCK_TEST',
        }),
      (e: unknown) => e instanceof OfficialDomainIsolationError,
    );
  });

  it('Cenario 6: identidade/permissoes do Game nao acessam rotas oficiais e mantem acesso isolado ao sandbox', async () => {
    const gameToken = testAuth.sign({
      sub: 'game-svc',
      system: 'KNIGHT_LEAGUE_GAME',
      roles: ['game_service'],
    });
    const officialRes = await fetch(`${srv.baseUrl}/competitions`, {
      headers: { Authorization: `Bearer ${gameToken}` },
    });
    assert.equal(officialRes.status, 403);

    const sandboxRes = await fetch(`${srv.baseUrl}/game-isolation/records`, {
      headers: { Authorization: `Bearer ${gameToken}` },
    });
    assert.equal(sandboxRes.status, 200);
  });
});

describe('Missao 02.8-B — Renderizacao dos 11 Estados Padronizados e Telemetria', () => {
  it('DataStatePanel renderiza os 11 IntegrationStatus sem mascarar erros como EMPTY', () => {
    const statuses: IntegrationStatus[] = [
      'IDLE',
      'LOADING',
      'SUCCESS',
      'EMPTY',
      'UNAVAILABLE',
      'UNAUTHORIZED',
      'FORBIDDEN',
      'VALIDATION_ERROR',
      'SERVER_ERROR',
      'NETWORK_ERROR',
      'CONTRACT_ERROR',
    ];

    for (const status of statuses) {
      const state: IntegrationState<string> =
        status === 'SUCCESS'
          ? { status, data: 'CONTEUDO_OFICIAL_OK', dataSource: 'OFFICIAL_CORE' }
          : { status, retryable: status === 'SERVER_ERROR' || status === 'NETWORK_ERROR' };

      const html = renderToStaticMarkup(
        React.createElement(DataStatePanel<string>, {
          integrationState: state,
          onRetry: () => {},
          children: (d: string) => React.createElement('div', null, d),
        }),
      );

      if (status === 'SUCCESS') {
        assert.ok(html.includes('CONTEUDO_OFICIAL_OK'));
      } else if (status === 'IDLE' || status === 'UNAVAILABLE') {
        assert.ok(html.includes('Aguardando documentação oficial'));
      } else if (status === 'LOADING') {
        assert.ok(html.includes('aria-busy="true"'));
      } else if (status === 'EMPTY') {
        assert.ok(html.includes('não retornou registros'));
      } else if (status === 'UNAUTHORIZED' || status === 'FORBIDDEN') {
        assert.ok(html.includes('role="alert"'));
        assert.equal(html.includes('não retornou registros'), false);
      } else {
        assert.ok(html.includes('role="alert"'));
        assert.equal(html.includes('não retornou registros'), false);
      }
    }

    assert.equal(toLegacyQueryState({ status: 'UNAVAILABLE' }).status, 'awaiting-contract');
    assert.equal(toLegacyQueryState({ status: 'UNAUTHORIZED' }).status, 'authentication');
    assert.equal(toLegacyQueryState({ status: 'CONTRACT_ERROR' }).status, 'error');
  });

  it('telemetria sanitiza tokens, credenciais, document_code e query strings', () => {
    const clean = sanitizeTechnicalMetadata({
      authorization: 'Bearer secret.jwt.token',
      token: 'abc',
      password: '123',
      document_code: '000.000.000-00',
      note: 'Bearer inline-secret',
      status: 401,
    }) as Record<string, unknown>;

    assert.equal(clean.authorization, '[REDACTED]');
    assert.equal(clean.token, '[REDACTED]');
    assert.equal(clean.password, '[REDACTED]');
    assert.equal(clean.document_code, '[REDACTED]');
    assert.equal(clean.note, '[REDACTED]');
    assert.equal(clean.status, 401);

    assert.equal(sanitizePathForLog('/people/p1?token=leak&doc=123'), '/people/p1');

    const logger = createBufferedEventLogger(10);
    logger.sink({
      type: 'AUTH_ERROR',
      clientMode: 'REAL_LOCKED',
      method: 'GET',
      path: '/teams?access_token=secret',
      status: 401,
      code: 'TOKEN_MISSING',
      timestamp: NOW_ISO,
    });
    const events = logger.getEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].path, '/teams');
    assert.equal(JSON.stringify(events).includes('secret'), false);
  });
});
