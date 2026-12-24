import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server/app.ts';
import { openDatabase, type KnightDb } from '../server/db/connection.ts';
import { initializeSchema } from '../server/db/schema.ts';
import { seedInitialData } from '../server/db/seed.ts';
import { createEphemeralTestAuth } from './_authHelper.ts';

type YamlValue = string | number | boolean | null | YamlValue[] | { [key: string]: YamlValue };
type JsonRecord = Record<string, any>;

/* -------------------------------------------------------------------------- */
/*  Parser YAML estrito e sem dependencias externas (OpenAPI 3.0.3)           */
/* -------------------------------------------------------------------------- */

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const prev = i > 0 ? raw[i - 1] : '';
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(prev))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

function unquoteSingle(s: string): string {
  return s.slice(1, -1).replace(/''/g, "'");
}

function unquoteDouble(s: string): string {
  return JSON.parse(s) as string;
}

function splitFlowTopLevel(inner: string): string[] {
  const parts: string[] = [];
  let buf = '';
  let depthCurly = 0;
  let depthBracket = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    const prev = i > 0 ? inner[i - 1] : '';
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      buf += ch;
    } else if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble;
      buf += ch;
    } else if (!inSingle && !inDouble) {
      if (ch === '{') depthCurly++;
      else if (ch === '}') depthCurly--;
      else if (ch === '[') depthBracket++;
      else if (ch === ']') depthBracket--;
      else if (ch === ',' && depthCurly === 0 && depthBracket === 0) {
        if (buf.trim().length > 0) parts.push(buf.trim());
        buf = '';
        continue;
      }
      buf += ch;
    } else {
      buf += ch;
    }
  }
  if (depthCurly !== 0 || depthBracket !== 0 || inSingle || inDouble) {
    throw new Error(`YAML flow syntax invalido: ${inner}`);
  }
  if (buf.trim().length > 0) parts.push(buf.trim());
  return parts;
}

function findMappingColon(line: string): number {
  let inSingle = false;
  let inDouble = false;
  let depthCurly = 0;
  let depthBracket = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === '{') depthCurly++;
      else if (ch === '}') depthCurly--;
      else if (ch === '[') depthBracket++;
      else if (ch === ']') depthBracket--;
      else if (ch === ':' && depthCurly === 0 && depthBracket === 0) {
        const next = line[i + 1];
        if (next === undefined || next === ' ') return i;
      }
    }
  }
  return -1;
}

function parseKey(raw: string): string {
  const k = raw.trim();
  if (k.startsWith('"') && k.endsWith('"')) return unquoteDouble(k);
  if (k.startsWith("'") && k.endsWith("'")) return unquoteSingle(k);
  return k;
}

function parseScalar(raw: string): YamlValue {
  const v = raw.trim();
  if (v === '' || v === 'null' || v === '~') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v.startsWith('"') && v.endsWith('"')) return unquoteDouble(v);
  if (v.startsWith("'") && v.endsWith("'")) return unquoteSingle(v);
  if (v.startsWith('{') && v.endsWith('}')) {
    const inner = v.slice(1, -1).trim();
    const obj: Record<string, YamlValue> = {};
    if (!inner) return obj;
    for (const part of splitFlowTopLevel(inner)) {
      const idx = findMappingColon(part);
      if (idx === -1) throw new Error(`Chave/valor flow invalido: "${part}"`);
      const key = parseKey(part.slice(0, idx));
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        throw new Error(`Chave duplicada em objeto flow YAML: "${key}"`);
      }
      obj[key] = parseScalar(part.slice(idx + 1));
    }
    return obj;
  }
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return splitFlowTopLevel(inner).map((item) => parseScalar(item));
  }
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function parseYaml(text: string): JsonRecord {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  function skipEmpty() {
    while (i < lines.length) {
      const stripped = stripInlineComment(lines[i]);
      if (stripped.trim() === '') i++;
      else break;
    }
  }

  function currentIndent(): number {
    const line = lines[i];
    const match = line.match(/^ */);
    return match ? match[0].length : 0;
  }

  function parseBlockScalar(parentIndent: number): string {
    const blockLines: string[] = [];
    let baseIndent: number | null = null;
    while (i < lines.length) {
      const rawLine = lines[i];
      if (rawLine.trim() === '') {
        blockLines.push('');
        i++;
        continue;
      }
      const ind = (rawLine.match(/^ */)?.[0].length) ?? 0;
      if (ind <= parentIndent) break;
      if (baseIndent === null) baseIndent = ind;
      blockLines.push(rawLine.slice(baseIndent));
      i++;
    }
    return blockLines.join('\n').trimEnd() + '\n';
  }

  function parseNode(minIndent: number): YamlValue {
    skipEmpty();
    if (i >= lines.length) return null;
    const indent = currentIndent();
    if (indent < minIndent) return null;

    const line = stripInlineComment(lines[i]).slice(indent);
    if (line.startsWith('- ') || line === '-') {
      return parseSequence(indent);
    }
    return parseMapping(indent);
  }

  function parseSequence(seqIndent: number): YamlValue[] {
    const arr: YamlValue[] = [];
    while (i < lines.length) {
      skipEmpty();
      if (i >= lines.length) break;
      const indent = currentIndent();
      if (indent < seqIndent) break;
      if (indent > seqIndent) {
        throw new Error(`Indentacao inesperada na linha ${i + 1}: "${lines[i]}"`);
      }
      const trimmed = stripInlineComment(lines[i]).slice(indent);
      if (!(trimmed.startsWith('- ') || trimmed === '-')) break;

      const afterDash = trimmed === '-' ? '' : trimmed.slice(2);
      i++;

      if (afterDash.trim() === '') {
        arr.push(parseNode(seqIndent + 1));
      } else if (afterDash.trim() === '|' || afterDash.trim() === '|-') {
        arr.push(parseBlockScalar(seqIndent));
      } else {
        const colonIdx = findMappingColon(afterDash);
        if (
          colonIdx !== -1 &&
          !afterDash.trim().startsWith('{') &&
          !afterDash.trim().startsWith('[') &&
          !(afterDash.trim().startsWith('"') && afterDash.trim().endsWith('"')) &&
          !(afterDash.trim().startsWith("'") && afterDash.trim().endsWith("'"))
        ) {
          const obj: Record<string, YamlValue> = {};
          const key = parseKey(afterDash.slice(0, colonIdx));
          const rest = afterDash.slice(colonIdx + 1).trim();
          const itemIndent = seqIndent + 2;
          if (rest === '') obj[key] = parseNode(itemIndent + 1);
          else if (rest === '|' || rest === '|-') obj[key] = parseBlockScalar(itemIndent);
          else obj[key] = parseScalar(rest);

          // Additional keys of the same mapping item
          while (i < lines.length) {
            skipEmpty();
            if (i >= lines.length) break;
            const nextInd = currentIndent();
            if (nextInd < itemIndent) break;
            if (nextInd > itemIndent) {
              throw new Error(`Indentacao inesperada na linha ${i + 1}: "${lines[i]}"`);
            }
            const nextContent = stripInlineComment(lines[i]).slice(nextInd);
            if (nextContent.startsWith('- ')) break;
            const cIdx = findMappingColon(nextContent);
            if (cIdx === -1) throw new Error(`Mapping invalido na linha ${i + 1}: "${lines[i]}"`);
            const nKey = parseKey(nextContent.slice(0, cIdx));
            if (Object.prototype.hasOwnProperty.call(obj, nKey)) {
              throw new Error(`Chave duplicada YAML "${nKey}" na linha ${i + 1}`);
            }
            const nRest = nextContent.slice(cIdx + 1).trim();
            i++;
            if (nRest === '') obj[nKey] = parseNode(itemIndent + 1);
            else if (nRest === '|' || nRest === '|-') obj[nKey] = parseBlockScalar(itemIndent);
            else obj[nKey] = parseScalar(nRest);
          }
          arr.push(obj);
        } else {
          arr.push(parseScalar(afterDash));
        }
      }
    }
    return arr;
  }

  function parseMapping(mapIndent: number): Record<string, YamlValue> {
    const obj: Record<string, YamlValue> = {};
    while (i < lines.length) {
      skipEmpty();
      if (i >= lines.length) break;
      const indent = currentIndent();
      if (indent < mapIndent) break;
      if (indent > mapIndent) {
        throw new Error(`Indentacao inesperada na linha ${i + 1}: "${lines[i]}"`);
      }
      const trimmed = stripInlineComment(lines[i]).slice(indent);
      if (trimmed.startsWith('- ')) break;
      const colonIdx = findMappingColon(trimmed);
      if (colonIdx === -1) {
        throw new Error(`Esperava chave: valor YAML na linha ${i + 1}: "${lines[i]}"`);
      }
      const key = parseKey(trimmed.slice(0, colonIdx));
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        throw new Error(`Chave duplicada YAML "${key}" na linha ${i + 1}`);
      }
      const rest = trimmed.slice(colonIdx + 1).trim();
      i++;
      if (rest === '') obj[key] = parseNode(mapIndent + 1);
      else if (rest === '|' || rest === '|-') obj[key] = parseBlockScalar(mapIndent);
      else obj[key] = parseScalar(rest);
    }
    return obj;
  }

  const parsed = parseNode(0);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Documento OpenAPI YAML deve ser um objeto raiz');
  }
  return parsed as JsonRecord;
}

/* -------------------------------------------------------------------------- */
/*  Resolucao de $ref e validador OpenAPI 3.0.3 contra respostas HTTP reais   */
/* -------------------------------------------------------------------------- */

function resolveRef(spec: JsonRecord, ref: string): JsonRecord {
  assert.ok(ref.startsWith('#/'), `$ref invalido: ${ref}`);
  const parts = ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur: any = spec;
  for (const part of parts) {
    assert.ok(cur && typeof cur === 'object' && Object.prototype.hasOwnProperty.call(cur, part), `$ref nao resolvido: ${ref}`);
    cur = cur[part];
  }
  return cur;
}

function validateAgainstSchema(
  spec: JsonRecord,
  schema: JsonRecord,
  value: any,
  loc = '$',
): void {
  if (schema.$ref) {
    return validateAgainstSchema(spec, resolveRef(spec, schema.$ref), value, loc);
  }
  if (schema.allOf) {
    for (const sub of schema.allOf) {
      validateAgainstSchema(spec, sub, value, loc);
    }
    return;
  }
  if (value === null) {
    assert.equal(schema.nullable, true, `${loc}: valor null nao permitido pelo schema`);
    return;
  }
  if (schema.enum) {
    assert.ok(
      schema.enum.includes(value),
      `${loc}: valor ${JSON.stringify(value)} fora do enum ${JSON.stringify(schema.enum)}`,
    );
  }
  if (!schema.type) return;

  switch (schema.type) {
    case 'string':
      assert.equal(typeof value, 'string', `${loc}: esperado string, recebido ${typeof value}`);
      break;
    case 'boolean':
      assert.equal(typeof value, 'boolean', `${loc}: esperado boolean, recebido ${typeof value}`);
      break;
    case 'integer':
      assert.ok(
        typeof value === 'number' && Number.isInteger(value),
        `${loc}: esperado integer, recebido ${JSON.stringify(value)}`,
      );
      break;
    case 'number':
      assert.ok(
        typeof value === 'number' && Number.isFinite(value),
        `${loc}: esperado number, recebido ${JSON.stringify(value)}`,
      );
      break;
    case 'array':
      assert.ok(Array.isArray(value), `${loc}: esperado array`);
      if (schema.items) {
        value.forEach((item, idx) => validateAgainstSchema(spec, schema.items, item, `${loc}[${idx}]`));
      }
      break;
    case 'object': {
      assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), `${loc}: esperado object`);
      if (Array.isArray(schema.required)) {
        for (const reqKey of schema.required) {
          assert.ok(
            Object.prototype.hasOwnProperty.call(value, reqKey),
            `${loc}: propriedade obrigatoria ausente "${reqKey}" (presentes: ${Object.keys(value).join(', ')})`,
          );
        }
      }
      if (schema.properties) {
        for (const [propKey, propSchema] of Object.entries(schema.properties)) {
          if (Object.prototype.hasOwnProperty.call(value, propKey)) {
            validateAgainstSchema(spec, propSchema as JsonRecord, value[propKey], `${loc}.${propKey}`);
          }
        }
      }
      break;
    }
    default:
      assert.fail(`${loc}: tipo OpenAPI desconhecido "${schema.type}"`);
  }
}

function collectAllRefs(node: any, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectAllRefs(item, out);
    return out;
  }
  if (typeof node.$ref === 'string') out.push(node.$ref);
  for (const val of Object.values(node)) collectAllRefs(val, out);
  return out;
}

function normalizeExpressPath(raw: string): string {
  return raw
    .replace(/\/+/g, '/')
    .replace(/\/$/, '')
    .replace(/:([A-Za-z0-9_]+)/g, '{$1}') || '/';
}

function mountRegexToPrefix(regexp: RegExp): string {
  const src = regexp.source;
  // Express 4 mount regex like /^\/modalities\/?(?=\/|$)/i
  const cleaned = src
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/')
    .replace(/\$$/, '');
  return cleaned || '';
}

function extractExpressRoutes(app: any): Set<string> {
  const routes = new Set<string>();

  function walk(stack: any[], prefix: string) {
    for (const layer of stack) {
      if (layer.route && layer.route.path) {
        const routePath = normalizeExpressPath(prefix + layer.route.path);
        for (const [method, enabled] of Object.entries(layer.route.methods)) {
          if (enabled) routes.add(`${method.toUpperCase()} ${routePath}`);
        }
      } else if (layer.name === 'router' && layer.handle?.stack) {
        const subPrefix = mountRegexToPrefix(layer.regexp);
        walk(layer.handle.stack, prefix + subPrefix);
      }
    }
  }

  walk(app._router.stack, '');
  const normalized = new Set<string>();
  for (const r of routes) {
    const [m, p] = r.split(' ');
    if (p.startsWith('/api/v1')) {
      const rel = p.slice('/api/v1'.length) || '/';
      normalized.add(`${m} ${rel}`);
    }
  }
  return normalized;
}

function getOpResponseSchema(spec: JsonRecord, openApiPath: string, method: string, status: string): JsonRecord {
  const op = spec.paths[openApiPath]?.[method.toLowerCase()];
  assert.ok(op, `Operacao ausente no OpenAPI: ${method.toUpperCase()} ${openApiPath}`);
  const resp = op.responses[status];
  assert.ok(resp, `Status ${status} ausente no OpenAPI para ${method.toUpperCase()} ${openApiPath}`);
  const resolved = resp.$ref ? resolveRef(spec, resp.$ref) : resp;
  const schema = resolved.content?.['application/json']?.schema;
  assert.ok(schema, `Schema ausente para ${method.toUpperCase()} ${openApiPath} ${status}`);
  return schema;
}

/* -------------------------------------------------------------------------- */
/*  Suite                                                                     */
/* -------------------------------------------------------------------------- */

const openapiRaw = fs.readFileSync(path.resolve('docs/openapi.yaml'), 'utf8');
const apiDocRaw = fs.readFileSync(path.resolve('docs/API_DOCUMENTATION.md'), 'utf8');
const spec = parseYaml(openapiRaw);

let db: KnightDb;
let app: ReturnType<typeof createApp>;
let server: http.Server;
let baseUrl: string;
let adminToken: string;

async function api(route: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      ...(options.headers ?? {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

before(async () => {
  db = openDatabase(':memory:');
  initializeSchema(db);
  seedInitialData(db);

  const testAuth = createEphemeralTestAuth();
  adminToken = testAuth.sign({
    sub: 'contract-test-admin',
    name: 'contract_test',
    system: 'OFFICIAL_ADMIN',
    permissions: ['admin:system', 'game:sandbox:read', 'game:sandbox:write'],
  });

  app = createApp(db, {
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

describe('Knight League Core — Validacao Estrutural do OpenAPI 3.0.3', () => {
  it('possui versao 3.0.3, 15 tags, 43 caminhos, 65 operacoes e contagens exatas por metodo', () => {
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(Array.isArray(spec.tags));
    assert.equal(spec.tags.length, 15);

    const pathKeys = Object.keys(spec.paths);
    assert.equal(pathKeys.length, 43);

    const counts: Record<string, number> = { get: 0, post: 0, patch: 0, delete: 0 };
    const opIds = new Set<string>();
    const tagNames = new Set(spec.tags.map((t: JsonRecord) => t.name));

    for (const [p, methodsObj] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(methodsObj as JsonRecord)) {
        assert.ok(m in counts, `Metodo inesperado ${m} em ${p}`);
        counts[m]++;
        assert.ok(typeof op.operationId === 'string' && op.operationId.length > 0, `operationId ausente em ${m} ${p}`);
        assert.ok(!opIds.has(op.operationId), `operationId duplicado: ${op.operationId}`);
        opIds.add(op.operationId);
        assert.ok(Array.isArray(op.tags) && op.tags.length === 1 && tagNames.has(op.tags[0]), `Tag invalida em ${m} ${p}`);
      }
    }

    assert.equal(opIds.size, 65);
    assert.deepEqual(counts, { get: 29, post: 22, patch: 13, delete: 1 });
  });

  it('resolve todos os $ref e nao utiliza GenericEnvelope ou GenericListEnvelope', () => {
    assert.equal(openapiRaw.includes('GenericEnvelope'), false);
    assert.equal(openapiRaw.includes('GenericListEnvelope'), false);
    const refs = collectAllRefs(spec);
    assert.ok(refs.length > 100);
    for (const ref of refs) {
      assert.ok(resolveRef(spec, ref), `$ref invalido: ${ref}`);
    }
  });

  it('define schemas 2xx especificos em todas as 65 operacoes, requestBody nas 35 escritas e ApiErrorResponse nos erros 4xx', () => {
    let writeCount = 0;
    for (const [p, methodsObj] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(methodsObj as JsonRecord)) {
        const responses = op.responses as JsonRecord;
        const okStatus = Object.keys(responses).filter((s) => s.startsWith('2'));
        assert.ok(okStatus.length >= 1, `${m} ${p} sem resposta 2xx`);

        for (const s of okStatus) {
          const schema = getOpResponseSchema(spec, p, m, s);
          assert.ok(schema.$ref || (schema.type === 'object' && schema.properties), `${m} ${p} ${s} sem DTO concreto`);
        }

        for (const [s, resp] of Object.entries(responses)) {
          if (s.startsWith('4')) {
            const resolved = (resp as JsonRecord).$ref ? resolveRef(spec, (resp as JsonRecord).$ref) : (resp as JsonRecord);
            const errSchema = resolved.content?.['application/json']?.schema;
            assert.equal(errSchema?.$ref, '#/components/schemas/ApiErrorResponse', `${m} ${p} ${s} deve usar ApiErrorResponse`);
          }
        }

        if (m === 'post' || m === 'patch') {
          writeCount++;
          const bodySchema = op.requestBody?.content?.['application/json']?.schema;
          assert.ok(bodySchema, `${m} ${p} sem requestBody application/json`);
          const resolvedBody = bodySchema.$ref ? resolveRef(spec, bodySchema.$ref) : bodySchema;
          assert.equal(resolvedBody.type, 'object', `${m} ${p} requestBody deve ser object`);
        }
      }
    }
    assert.equal(writeCount, 35);
  });

  it('mantem paridade exata entre OpenAPI, Express, GET /api/v1/docs e docs/API_DOCUMENTATION.md', async () => {
    const openApiOps = new Set<string>();
    const opIds: string[] = [];
    for (const [p, methodsObj] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(methodsObj as JsonRecord)) {
        openApiOps.add(`${m.toUpperCase()} ${p}`);
        opIds.push(op.operationId);
      }
    }

    const expressOps = extractExpressRoutes(app);
    assert.equal(expressOps.size, 65, `Express montou ${expressOps.size} rotas em vez de 65`);
    assert.deepEqual([...expressOps].sort(), [...openApiOps].sort());

    const docsRes = await api('/docs');
    assert.equal(docsRes.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/docs', 'get', '200'), docsRes.body);
    assert.equal(docsRes.body.endpoints.length, 65);
    const docsOps = new Set<string>(
      docsRes.body.endpoints.map((e: JsonRecord) => `${e.method} ${normalizeExpressPath(e.path.replace(/^\/api\/v1/, ''))}`),
    );
    assert.deepEqual([...docsOps].sort(), [...openApiOps].sort());

    assert.equal(apiDocRaw.includes('400 ENDPOINT_NOT_FOUND'), false);
    assert.equal(apiDocRaw.includes('404 ENDPOINT_NOT_FOUND'), true);
    for (const opId of opIds) {
      assert.ok(apiDocRaw.includes(opId), `operationId "${opId}" ausente em docs/API_DOCUMENTATION.md`);
    }
  });
});

describe('Knight League Core — Validacao de Contratos HTTP Reais (15 modulos)', () => {
  it('valida respostas reais de todos os 15 modulos contra os DTOs do OpenAPI', async () => {
    // 1. Health
    const health = await api('/health');
    assert.equal(health.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/health', 'get', '200'), health.body);

    // 404 ENDPOINT_NOT_FOUND
    const notFound = await api('/rota-inexistente');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.body.error.code, 'ENDPOINT_NOT_FOUND');
    validateAgainstSchema(spec, resolveRef(spec, '#/components/schemas/ApiErrorResponse'), notFound.body);

    // 2. Modalities + positions + DELETE special envelope
    const mods = await api('/modalities');
    assert.equal(mods.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities', 'get', '200'), mods.body);

    const modPatch = await api('/modalities/mod-01', {
      method: 'PATCH',
      body: JSON.stringify({ roster_min_size: 1, roster_max_size: 15 }),
    });
    assert.equal(modPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}', 'patch', '200'), modPatch.body);

    const posCreate = await api('/modalities/mod-01/positions', {
      method: 'POST',
      body: JSON.stringify({ code: 'CT-POS', name: 'Posicao Contrato', abbreviation: 'PCT' }),
    });
    assert.equal(posCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}/positions', 'post', '201'), posCreate.body);
    const posId = posCreate.body.data.id;

    const modDetail = await api('/modalities/mod-01');
    assert.equal(modDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}', 'get', '200'), modDetail.body);

    const posList = await api('/modalities/mod-01/positions');
    assert.equal(posList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}/positions', 'get', '200'), posList.body);

    const posPatch = await api(`/modalities/mod-01/positions/${posId}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_required: true }),
    });
    assert.equal(posPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}/positions/{posId}', 'patch', '200'), posPatch.body);

    // 3. Teams
    const teamCreate = await api('/teams', {
      method: 'POST',
      body: JSON.stringify({ code: 'CT-T1', name: 'Equipe Contrato', short_name: 'ECT' }),
    });
    assert.equal(teamCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams', 'post', '201'), teamCreate.body);
    const teamId = teamCreate.body.data.id;

    const teamList = await api('/teams');
    assert.equal(teamList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams', 'get', '200'), teamList.body);

    const teamPatch = await api(`/teams/${teamId}`, {
      method: 'PATCH',
      body: JSON.stringify({ city: 'Sao Paulo' }),
    });
    assert.equal(teamPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams/{id}', 'patch', '200'), teamPatch.body);

    // 4. People + raw 0|1 exception verification
    const personCreate = await api('/people', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Pessoa Contrato', document_code: 'DOC-CT-1' }),
    });
    assert.equal(personCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/people', 'post', '201'), personCreate.body);
    const personId = personCreate.body.data.id;

    const personPatch = await api(`/people/${personId}`, {
      method: 'PATCH',
      body: JSON.stringify({ display_name: 'Pessoa CT' }),
    });
    assert.equal(personPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/people/{id}', 'patch', '200'), personPatch.body);

    // 5. Presidents
    const presAssign = await api('/presidents/assign', {
      method: 'POST',
      body: JSON.stringify({ team_id: teamId, person_id: personId }),
    });
    assert.equal(presAssign.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/presidents/assign', 'post', '201'), presAssign.body);

    const presList = await api('/presidents');
    assert.equal(presList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/presidents', 'get', '200'), presList.body);

    const teamPres = await api(`/teams/${teamId}/presidents`);
    assert.equal(teamPres.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams/{id}/presidents', 'get', '200'), teamPres.body);
    assert.ok('person_code' in teamPres.body.data[0]);

    // 6. Athletes + raw 0|1 exception in /people/:id and /athletes/:id
    const athCreate = await api('/athletes', {
      method: 'POST',
      body: JSON.stringify({ person_id: personId, draft_eligible: true, draft_year: 2027 }),
    });
    assert.equal(athCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/athletes', 'post', '201'), athCreate.body);
    const athId = athCreate.body.data.id;

    const athPatch = await api(`/athletes/${athId}`, {
      method: 'PATCH',
      body: JSON.stringify({ bio_notes: 'Nota de contrato' }),
    });
    assert.equal(athPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/athletes/{id}', 'patch', '200'), athPatch.body);

    const athList = await api('/athletes');
    assert.equal(athList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/athletes', 'get', '200'), athList.body);

    const peopleList = await api('/people');
    assert.equal(peopleList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/people', 'get', '200'), peopleList.body);

    const personDetail = await api(`/people/${personId}`);
    assert.equal(personDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/people/{id}', 'get', '200'), personDetail.body);
    assert.equal(personDetail.body.data.athlete_profile.draft_eligible, 1);
    assert.equal(personDetail.body.data.presidencies[0].is_current, 1);

    // 7. Seasons
    const seasonCreate = await api('/seasons', {
      method: 'POST',
      body: JSON.stringify({ code: 'S2028-CT', name: 'Temporada Contrato', year: 2028 }),
    });
    assert.equal(seasonCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/seasons', 'post', '201'), seasonCreate.body);

    const seasonPatch = await api(`/seasons/${seasonCreate.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(seasonPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/seasons/{id}', 'patch', '200'), seasonPatch.body);

    const seasonList = await api('/seasons');
    assert.equal(seasonList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/seasons', 'get', '200'), seasonList.body);

    // 8. Rosters
    const rosterCreate = await api('/rosters', {
      method: 'POST',
      body: JSON.stringify({ team_id: teamId, modality_id: 'mod-01', season_id: 'season-2027' }),
    });
    assert.equal(rosterCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters', 'post', '201'), rosterCreate.body);
    const rosterId = rosterCreate.body.data.id;

    const rosterPatch = await api(`/rosters/${rosterId}`, {
      method: 'PATCH',
      body: JSON.stringify({ max_athletes: 10 }),
    });
    assert.equal(rosterPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters/{id}', 'patch', '200'), rosterPatch.body);

    const entryCreate = await api(`/rosters/${rosterId}/entries`, {
      method: 'POST',
      body: JSON.stringify({ athlete_id: athId, primary_position_id: posId, jersey_number: 10 }),
    });
    assert.equal(entryCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters/{id}/entries', 'post', '201'), entryCreate.body);

    const entryPatch = await api(`/rosters/${rosterId}/entries/${entryCreate.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ squad_role: 'CAPTAIN' }),
    });
    assert.equal(entryPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters/{id}/entries/{entryId}', 'patch', '200'), entryPatch.body);

    const rosterList = await api('/rosters');
    assert.equal(rosterList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters', 'get', '200'), rosterList.body);

    const rosterDetail = await api(`/rosters/${rosterId}`);
    assert.equal(rosterDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rosters/{id}', 'get', '200'), rosterDetail.body);

    const teamRosters = await api(`/teams/${teamId}/rosters`);
    assert.equal(teamRosters.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams/{id}/rosters', 'get', '200'), teamRosters.body);

    const athDetail = await api(`/athletes/${athId}`);
    assert.equal(athDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/athletes/{id}', 'get', '200'), athDetail.body);
    assert.equal(athDetail.body.data.roster_history[0].is_active, 1);

    // 9. Draft
    const draftEvents = await api('/draft/events');
    assert.equal(draftEvents.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/events', 'get', '200'), draftEvents.body);

    const draftPatch = await api('/draft/2027', {
      method: 'PATCH',
      body: JSON.stringify({ rounds_count: 2 }),
    });
    assert.equal(draftPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/{year}', 'patch', '200'), draftPatch.body);

    const pickCreate = await api('/draft/2027/picks', {
      method: 'POST',
      body: JSON.stringify({ round_number: 2, pick_in_round: 1, overall_pick: 49, original_team_id: teamId }),
    });
    assert.equal(pickCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/{year}/picks', 'post', '201'), pickCreate.body);

    const draftYear = await api('/draft/2027');
    assert.equal(draftYear.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/{year}', 'get', '200'), draftYear.body);

    const swapRes = await api('/draft/2027/swap', {
      method: 'POST',
      body: JSON.stringify({ pick_a_id: draftYear.body.data.picks[0].id, pick_b_id: draftYear.body.data.picks[1].id }),
    });
    assert.equal(swapRes.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/{year}/swap', 'post', '200'), swapRes.body);

    const pickPatch = await api(`/draft/picks/${pickCreate.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ current_team_id: 'team-01' }),
    });
    assert.equal(pickPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/draft/picks/{pickId}', 'patch', '200'), pickPatch.body);

    const teamDetail = await api(`/teams/${teamId}`);
    assert.equal(teamDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/teams/{id}', 'get', '200'), teamDetail.body);
    assert.equal('person_code' in teamDetail.body.data.presidents[0], false);

    // 10. Competitions + stages + groups + group teams
    const compCreate = await api('/competitions', {
      method: 'POST',
      body: JSON.stringify({ code: 'CMP-CT-1', name: 'Comp Contrato', modality_id: 'mod-01', season_id: 'season-2027' }),
    });
    assert.equal(compCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions', 'post', '201'), compCreate.body);
    const compId = compCreate.body.data.id;

    const compPatch = await api(`/competitions/${compId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'SCHEDULED' }),
    });
    assert.equal(compPatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions/{id}', 'patch', '200'), compPatch.body);

    const stageCreate = await api(`/competitions/${compId}/stages`, {
      method: 'POST',
      body: JSON.stringify({ stage_order: 1, name: 'Fase Contrato' }),
    });
    assert.equal(stageCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions/{id}/stages', 'post', '201'), stageCreate.body);
    const stageId = stageCreate.body.data.id;

    const groupCreate = await api(`/competitions/stages/${stageId}/groups`, {
      method: 'POST',
      body: JSON.stringify({ code: 'A', name: 'Grupo A', max_teams: 4 }),
    });
    assert.equal(groupCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions/stages/{stageId}/groups', 'post', '201'), groupCreate.body);
    const groupId = groupCreate.body.data.id;

    const groupTeamCreate = await api(`/competitions/groups/${groupId}/teams`, {
      method: 'POST',
      body: JSON.stringify({ team_id: teamId, seed: 1 }),
    });
    assert.equal(groupTeamCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions/groups/{groupId}/teams', 'post', '201'), groupTeamCreate.body);

    // 11. Matches (including blocked Game write)
    const matchCreate = await api('/matches', {
      method: 'POST',
      body: JSON.stringify({
        competition_id: compId,
        stage_id: stageId,
        group_id: groupId,
        participants: [{ team_id: teamId, side_label: 'A' }],
      }),
    });
    assert.equal(matchCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/matches', 'post', '201'), matchCreate.body);
    const matchId = matchCreate.body.data.id;

    const blocked = await api('/matches', {
      method: 'POST',
      headers: { 'X-Source-System': 'KNIGHT_LEAGUE_GAME' },
      body: JSON.stringify({ competition_id: compId, stage_id: stageId }),
    });
    assert.equal(blocked.status, 403);
    validateAgainstSchema(spec, resolveRef(spec, '#/components/schemas/ApiErrorResponse'), blocked.body);

    const matchStatus = await api(`/matches/${matchId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'LIVE' }),
    });
    assert.equal(matchStatus.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/matches/{id}/status', 'patch', '200'), matchStatus.body);

    const matchResult = await api(`/matches/${matchId}/result`, {
      method: 'POST',
      body: JSON.stringify({ result_payload: { note: 'ct' }, official_winner_team_id: teamId }),
    });
    assert.equal(matchResult.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/matches/{id}/result', 'post', '200'), matchResult.body);

    const matchList = await api('/matches');
    assert.equal(matchList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/matches', 'get', '200'), matchList.body);

    const compList = await api('/competitions');
    assert.equal(compList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions', 'get', '200'), compList.body);

    const compDetail = await api(`/competitions/${compId}`);
    assert.equal(compDetail.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/competitions/{id}', 'get', '200'), compDetail.body);

    // 12. Game Isolation (verify blockedAttempts lacks parsed `before`)
    const simCreate = await api('/game-isolation/records', {
      method: 'POST',
      body: JSON.stringify({ external_match_ref: 'SIM-CT-1', modality_id: 'mod-01', payload: { simulated: true } }),
    });
    assert.equal(simCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/game-isolation/records', 'post', '201'), simCreate.body);

    const simList = await api('/game-isolation/records');
    assert.equal(simList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/game-isolation/records', 'get', '200'), simList.body);
    assert.ok(simList.body.blockedAttempts.length >= 1);
    assert.equal('before' in simList.body.blockedAttempts[0], false);

    // 13. Ratings & Stats
    const rDefCreate = await api('/ratings-stats/ratings/definitions', {
      method: 'POST',
      body: JSON.stringify({ code: 'RDEF-CT', name: 'Rating CT', scope: 'TEAM', modality_id: 'MOD-01', scale_min: 0, scale_max: 100 }),
    });
    assert.equal(rDefCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/ratings/definitions', 'post', '201'), rDefCreate.body);

    const rDefList = await api('/ratings-stats/ratings/definitions');
    assert.equal(rDefList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/ratings/definitions', 'get', '200'), rDefList.body);

    const rSnapCreate = await api('/ratings-stats/ratings/snapshots', {
      method: 'POST',
      body: JSON.stringify({ definition_id: rDefCreate.body.data.id, entity_type: 'TEAM', entity_id: teamId, value: 80 }),
    });
    assert.equal(rSnapCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/ratings/snapshots', 'post', '201'), rSnapCreate.body);

    const rSnapList = await api('/ratings-stats/ratings/snapshots');
    assert.equal(rSnapList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/ratings/snapshots', 'get', '200'), rSnapList.body);

    const sDefCreate = await api('/ratings-stats/stats/definitions', {
      method: 'POST',
      body: JSON.stringify({ code: 'SDEF-CT', name: 'Stat CT', modality_id: 'MOD-01', entity_scope: 'TEAM', unit: 'pts' }),
    });
    assert.equal(sDefCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/stats/definitions', 'post', '201'), sDefCreate.body);

    const sDefList = await api('/ratings-stats/stats/definitions');
    assert.equal(sDefList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/stats/definitions', 'get', '200'), sDefList.body);

    const sRecCreate = await api('/ratings-stats/stats/records', {
      method: 'POST',
      body: JSON.stringify({ metric_definition_id: sDefCreate.body.data.id, entity_type: 'TEAM', entity_id: teamId, value_numeric: 5 }),
    });
    assert.equal(sRecCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/stats/records', 'post', '201'), sRecCreate.body);

    const sRecList = await api('/ratings-stats/stats/records');
    assert.equal(sRecList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/ratings-stats/stats/records', 'get', '200'), sRecList.body);

    // 14. Rules & Audit Log
    const ruleCreate = await api('/rules', {
      method: 'POST',
      body: JSON.stringify({ code: 'RULE-CT-1', version_tag: '1.0.0', title: 'Regra CT', status: 'DRAFT' }),
    });
    assert.equal(ruleCreate.status, 201);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rules', 'post', '201'), ruleCreate.body);

    const rulePatch = await api(`/rules/${ruleCreate.body.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ summary: 'Atualizada' }),
    });
    assert.equal(rulePatch.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rules/{id}', 'patch', '200'), rulePatch.body);

    const ruleList = await api('/rules');
    assert.equal(ruleList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rules', 'get', '200'), ruleList.body);

    const auditList = await api('/rules/audit-log');
    assert.equal(auditList.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/rules/audit-log', 'get', '200'), auditList.body);

    // 15. DELETE unused modality position special envelope
    const posDelCreate = await api('/modalities/mod-02/positions', {
      method: 'POST',
      body: JSON.stringify({ code: 'DEL-POS', name: 'Posicao Removivel', abbreviation: 'DEL' }),
    });
    assert.equal(posDelCreate.status, 201);
    const posDel = await api(`/modalities/mod-02/positions/${posDelCreate.body.data.id}`, { method: 'DELETE' });
    assert.equal(posDel.status, 200);
    validateAgainstSchema(spec, getOpResponseSchema(spec, '/modalities/{id}/positions/{posId}', 'delete', '200'), posDel.body);
    assert.deepEqual(posDel.body, { deleted: true });
  });
});
