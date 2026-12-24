import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.ts';
import { openDatabase, type KnightDb } from '../server/db/connection.ts';
import { initializeSchema } from '../server/db/schema.ts';
import { seedInitialData } from '../server/db/seed.ts';
import { parseAllowedOrigins } from '../server/security/config.ts';
import { sanitizeForAudit } from '../server/security/sanitize.ts';
import { createEphemeralTestAuth } from './_authHelper.ts';

async function listen(app: ReturnType<typeof createApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Porta invalida');
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('Knight League Core — Seguranca Padrao (Sem Provedor Configurado)', () => {
  let db: KnightDb;
  let srv: Awaited<ReturnType<typeof listen>>;

  before(async () => {
    db = openDatabase(':memory:');
    initializeSchema(db);
    seedInitialData(db);
    srv = await listen(createApp(db));
  });

  after(async () => {
    await srv.close();
    db.close();
  });

  it('nega acesso por padrao em rotas protegidas e entrega apenas health minimo publico', async () => {
    const health = await fetch(`${srv.baseUrl}/health`);
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as Record<string, unknown>;
    assert.equal(healthBody.status, 'ok');
    assert.equal('counts' in healthBody, false);
    assert.equal('guards' in healthBody, false);

    const teamsNoToken = await fetch(`${srv.baseUrl}/teams`);
    assert.equal(teamsNoToken.status, 401);
    const err1 = (await teamsNoToken.json()) as { error: { code: string } };
    assert.equal(err1.error.code, 'TOKEN_MISSING');

    const docsNoToken = await fetch(`${srv.baseUrl}/docs`);
    assert.equal(docsNoToken.status, 401);

    // Qualquer token arbitrario sem provedor oficial configurado eh rejeitado (503)
    const fakeBearer = await fetch(`${srv.baseUrl}/teams`, {
      headers: { Authorization: 'Bearer fake.token.value' },
    });
    assert.equal(fakeBearer.status, 503);
    const err2 = (await fakeBearer.json()) as { error: { code: string } };
    assert.equal(err2.error.code, 'AUTH_PROVIDER_NOT_CONFIGURED');
  });

  it('bloqueia origem CORS desconhecida por padrao e recusa wildcard "*" na config', async () => {
    const res = await fetch(`${srv.baseUrl}/health`, {
      headers: { Origin: 'https://evil.example.invalid' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);

    assert.throws(() => parseAllowedOrigins('*'), /wildcard/i);
    assert.throws(() => parseAllowedOrigins('https://ok.example.invalid,*'), /wildcard/i);
  });

  it('emite cabecalhos de seguranca e nao habilita HSTS sem HTTPS real', async () => {
    const res = await fetch(`${srv.baseUrl}/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    assert.equal(res.headers.get('strict-transport-security'), null);
  });
});

describe('Knight League Core — Autenticacao, RBAC, Isolamento e HTTP Hardening', () => {
  let db: KnightDb;
  let srv: Awaited<ReturnType<typeof listen>>;
  const testAuth = createEphemeralTestAuth({
    roleBindings: {
      configured_reader: ['official:read'],
    },
  });

  before(async () => {
    db = openDatabase(':memory:');
    initializeSchema(db);
    seedInitialData(db);

    const app = createApp(db, {
      authProvider: testAuth.provider,
      securityConfig: {
        allowedOrigins: ['https://portal.knightleague.invalid'],
        authIssuer: testAuth.issuer,
        authAudience: testAuth.audience,
        roleBindings: testAuth.roleBindings,
        jsonBodyLimit: '8kb',
        rateLimitWindowMs: 60_000,
        rateLimitMaxRequests: 80,
        rateLimitWriteMaxRequests: 25,
      },
    });
    srv = await listen(app);
  });

  after(async () => {
    await srv.close();
    db.close();
  });

  it('rejeita token ausente, malformado, alg=none, expirado, adulterado, emissor/audiencia invalidos e identidade vazia', async () => {
    const now = Math.floor(Date.now() / 1000);
    const otherSecret = crypto.randomBytes(32);

    const cases: Array<[string, string, string]> = [
      ['malformed scheme', 'Basic abc', 'TOKEN_MALFORMED'],
      ['malformed jwt', 'Bearer not-a-jwt', 'TOKEN_MALFORMED'],
      [
        'alg none',
        `Bearer ${testAuth.sign({ sub: 'u1', permissions: ['admin:system'] }, { alg: 'none' })}`,
        'TOKEN_INVALID_SIGNATURE',
      ],
      [
        'wrong signature',
        `Bearer ${testAuth.sign({ sub: 'u1', permissions: ['admin:system'] }, undefined, otherSecret)}`,
        'TOKEN_INVALID_SIGNATURE',
      ],
      [
        'expired',
        `Bearer ${testAuth.sign({ sub: 'u1', exp: now - 120, permissions: ['official:read'] })}`,
        'TOKEN_EXPIRED',
      ],
      [
        'not yet valid',
        `Bearer ${testAuth.sign({ sub: 'u1', nbf: now + 600, permissions: ['official:read'] })}`,
        'TOKEN_NOT_YET_VALID',
      ],
      [
        'wrong issuer',
        `Bearer ${testAuth.sign({ sub: 'u1', iss: 'https://fake.invalid', permissions: ['official:read'] })}`,
        'TOKEN_INVALID_ISSUER',
      ],
      [
        'wrong audience',
        `Bearer ${testAuth.sign({ sub: 'u1', aud: 'other-service', permissions: ['official:read'] })}`,
        'TOKEN_INVALID_AUDIENCE',
      ],
      [
        'empty sub',
        `Bearer ${testAuth.sign({ sub: '   ', permissions: ['official:read'] })}`,
        'PRINCIPAL_UNRECOGNIZED',
      ],
    ];

    for (const [label, authHeader, expectedCode] of cases) {
      const res = await fetch(`${srv.baseUrl}/teams`, {
        headers: { Authorization: authHeader },
      });
      assert.equal(res.status, 401, `${label} deveria retornar 401`);
      const body = (await res.json()) as { error: { code: string } };
      assert.equal(body.error.code, expectedCode, `${label}: codigo inesperado`);
    }
  });

  it('aplica RBAC deny-by-default: funcao desconhecida, leitura sem escrita, PII restrito e admin', async () => {
    const unknownRoleToken = testAuth.sign({
      sub: 'user-no-role',
      system: 'OFFICIAL_PORTAL',
      roles: ['unconfigured_role'],
      permissions: [],
    });
    const rUnknown = await fetch(`${srv.baseUrl}/teams`, {
      headers: { Authorization: `Bearer ${unknownRoleToken}` },
    });
    assert.equal(rUnknown.status, 403);

    const readerToken = testAuth.sign({
      sub: 'reader-1',
      system: 'OFFICIAL_PORTAL',
      roles: ['configured_reader'],
      permissions: [],
    });
    assert.equal(
      (await fetch(`${srv.baseUrl}/teams`, { headers: { Authorization: `Bearer ${readerToken}` } })).status,
      200
    );
    // Leitura comum nao acessa escrita
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/teams`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${readerToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ code: 'X', name: 'X', short_name: 'X' }),
        })
      ).status,
      403
    );
    // Leitura comum nao acessa PII (/people) nem audit log (/rules/audit-log)
    assert.equal(
      (await fetch(`${srv.baseUrl}/people`, { headers: { Authorization: `Bearer ${readerToken}` } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/rules/audit-log`, {
          headers: { Authorization: `Bearer ${readerToken}` },
        })
      ).status,
      403
    );
  });

  it('bloqueia Knight League Game mesmo com cabecalhos falsificados e mesmo com permissao admin:system', async () => {
    const gameToken = testAuth.sign({
      sub: 'kl-game-svc',
      system: 'KNIGHT_LEAGUE_GAME',
      permissions: ['admin:system', 'official:results:write', 'game:sandbox:read', 'game:sandbox:write'],
    });

    // Tentativa de falsificar X-Source-System: OFFICIAL_MANUAL nao burla Camada 1!
    const officialRead = await fetch(`${srv.baseUrl}/teams`, {
      headers: {
        Authorization: `Bearer ${gameToken}`,
        'X-Source-System': 'OFFICIAL_MANUAL',
      },
    });
    assert.equal(officialRead.status, 403);
    assert.equal(((await officialRead.json()) as { error: { code: string } }).error.code, 'GAME_SOURCE_FORBIDDEN');

    const officialWrite = await fetch(`${srv.baseUrl}/matches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gameToken}`,
        'Content-Type': 'application/json',
        'X-Source-System': 'OFFICIAL_MANUAL',
        'X-Actor': 'fake_admin',
      },
      body: JSON.stringify({ data_source: 'OFFICIAL_MANUAL' }),
    });
    assert.equal(officialWrite.status, 403);

    // Canal isolado permanece acessivel para o Game sem tocar dados oficiais
    const sandbox = await fetch(`${srv.baseUrl}/game-isolation/records`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gameToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        external_match_ref: 'SIM-SEC-01',
        modality_id: 'mod-01',
        payload: { score: [1, 0] },
      }),
    });
    assert.equal(sandbox.status, 201);

    // Camada 2: principal oficial tentando enviar sinal de origem do Game tambem eh bloqueado
    const officialWriter = testAuth.sign({
      sub: 'official-writer',
      system: 'OFFICIAL_ADMIN',
      permissions: ['official:write', 'official:results:write'],
    });
    const smuggled = await fetch(`${srv.baseUrl}/matches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${officialWriter}`,
        'Content-Type': 'application/json',
        'X-Source-System': 'KNIGHT_LEAGUE_GAME',
      },
      body: JSON.stringify({ competition_id: 'fake', stage_id: 'fake' }),
    });
    assert.equal(smuggled.status, 403);
  });

  it('aplica CORS explicito, bloqueia metodo PUT (405), payload excessivo (413) e rate limit (429)', async () => {
    const allowedPreflight = await fetch(`${srv.baseUrl}/teams`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://portal.knightleague.invalid',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(allowedPreflight.status, 204);
    assert.equal(
      allowedPreflight.headers.get('access-control-allow-origin'),
      'https://portal.knightleague.invalid'
    );

    const deniedOrigin = await fetch(`${srv.baseUrl}/teams`, {
      headers: { Origin: 'https://attacker.invalid' },
    });
    assert.equal(deniedOrigin.status, 403);
    assert.equal(deniedOrigin.headers.get('access-control-allow-origin'), null);

    const putMethod = await fetch(`${srv.baseUrl}/teams`, { method: 'PUT' });
    assert.equal(putMethod.status, 405);

    const adminToken = testAuth.sign({
      sub: 'payload-tester',
      system: 'OFFICIAL_ADMIN',
      permissions: ['official:write'],
    });
    const huge = await fetch(`${srv.baseUrl}/teams`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ pad: 'a'.repeat(12_000) }),
    });
    assert.equal(huge.status, 413);

    // Rate limiting em app isolado com janela curta e limite 2
    const rlDb = openDatabase(':memory:');
    initializeSchema(rlDb);
    seedInitialData(rlDb);
    const rlSrv = await listen(
      createApp(rlDb, {
        authProvider: testAuth.provider,
        securityConfig: { rateLimitWindowMs: 60_000, rateLimitMaxRequests: 2 },
      })
    );
    try {
      assert.equal((await fetch(`${rlSrv.baseUrl}/health`)).status, 200);
      assert.equal((await fetch(`${rlSrv.baseUrl}/health`)).status, 200);
      const blocked = await fetch(`${rlSrv.baseUrl}/health`);
      assert.equal(blocked.status, 429);
      assert.ok(blocked.headers.get('retry-after'));
    } finally {
      await rlSrv.close();
      rlDb.close();
    }
  });

  it('preserva imutabilidade do audit log, sanitiza segredos e aplica trigger BEFORE UPDATE em matches', () => {
    const sanitized = sanitizeForAudit({
      token: 'secret-jwt',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.a.b',
      nested: { password: '123', document_code: 'DOC-999', safe: 'ok' },
    }) as Record<string, unknown>;
    assert.equal(sanitized.token, '[REDACTED]');
    assert.equal(sanitized.authorization, '[REDACTED]');
    assert.equal((sanitized.nested as Record<string, unknown>).password, '[REDACTED]');
    assert.equal((sanitized.nested as Record<string, unknown>).document_code, '[REDACTED]');
    assert.equal((sanitized.nested as Record<string, unknown>).safe, 'ok');

    // Logs negados foram persistidos com sucesso
    const deniedCount = (
      db
        .prepare("SELECT COUNT(*) AS c FROM entity_audit_log WHERE action IN ('AUTH_DENIED','ACCESS_DENIED','BLOCKED_GAME_WRITE','CORS_ORIGIN_DENIED')")
        .get() as { c: number }
    ).c;
    assert.ok(deniedCount >= 5);

    // Tentativa de adulterar/apagar audit log bloqueada por triggers SQLite
    const sample = db.prepare('SELECT id FROM entity_audit_log LIMIT 1').get() as { id: string };
    assert.throws(
      () => db.prepare("UPDATE entity_audit_log SET action = 'TAMPERED' WHERE id = ?").run(sample.id),
      /AUDIT_LOG_IMMUTABLE/
    );
    assert.throws(
      () => db.prepare('DELETE FROM entity_audit_log WHERE id = ?').run(sample.id),
      /AUDIT_LOG_IMMUTABLE/
    );

    // Migracao aditiva 1.0.1 presente
    const mig = db
      .prepare('SELECT version FROM schema_migrations WHERE version = ?')
      .get('1.0.1-security-triggers') as { version: string } | undefined;
    assert.equal(mig?.version, '1.0.1-security-triggers');
  });
});
