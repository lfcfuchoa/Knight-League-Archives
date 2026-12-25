# Auditoria de Segurança e LGPD — Missão 02.8-C.1

> **Método:** inspeção direta da implementação em `server/security/`, `server/lib/`, `server/modules/`, `server/app.ts`, `server.ts`, `src/core/`, combinada com varredura estática, auditoria de dependências e sonda empírica com dados fictícios.

---

## 1. Controles Confirmados como Íntegros

| Controle | Arquivo / Linha | Evidência real |
|---|---|---|
| Autenticação negada por padrão | `server/security/auth.ts:59–81`, `server/app.ts:103` | `UnconfiguredAuthProvider` retorna `401 TOKEN_MISSING` sem token e `503 AUTH_PROVIDER_NOT_CONFIGURED` com qualquer Bearer arbitrário. |
| RBAC negado por padrão | `server/security/rbac.ts:10–47, 119–120` | `roleBindings` vazio por padrão; rota não mapeada exige `admin:system`. `admin:system` cobre apenas `official:*`, nunca `game:*`. |
| Identidade JWT somente no servidor | `server/security/auth.ts:122–258` | Valida formato 3 segmentos, `alg === 'HS256'`, `typ` (`undefined` ou `'JWT'`), `timingSafeEqual` na assinatura, `exp` obrigatório e `nbf` quando presente; nunca lê `X-Actor`. |
| Isolamento Game em 2 camadas | `server/security/isolation.ts:15–79` | Camada 1 bloqueia `req.auth.system === 'KNIGHT_LEAGUE_GAME'` com `403 GAME_SOURCE_FORBIDDEN` em qualquer rota oficial (mesmo com papel/cabeçalho forjado). Camada 2 inspeciona cabeçalhos/payload em escritas. |
| CORS restritivo (sem `*`) | `server/security/config.ts:57–81`, `server/security/http.ts:59–104` | Wildcard `*` lança exceção; origem desconhecida recebe `403 CORS_ORIGIN_DENIED` sem `Access-Control-Allow-Origin`. |
| Headers de segurança API & HSTS opt-in | `server/security/http.ts:8–37` | `nosniff`, `no-referrer`, `COOP: same-origin`, `CORP`, `Permissions-Policy`, `CSP` em `/api/v1/*`, `Cache-Control: no-store`, `HSTS` somente se `enableHsts && req.secure`. |
| Limite de corpo e guarda de método | `server/app.ts:81, 83`, `server/security/http.ts:106–120` | JSON limitado a `256kb` (`413`); métodos fora de `GET/POST/PATCH/DELETE/OPTIONS/HEAD` retornam `405`. |
| Queries parametrizadas e permissão do arquivo SQLite | `server/db/connection.ts:25`, `server/modules/*.ts` | SQLite usa `chmod 0o600` em arquivo local e prepared statements com placeholders `?` (tabelas em `health.ts` são literais internos). |
| Ausência de segredos, storage web e DOM sinks | Varredura `src/`, `server/`, `server.ts` | Zero `AIza`/`sk-`/`ghp_`/`AKIA`, zero `.env` real (apenas `.env.example`), zero uso executável de `localStorage`/`sessionStorage`, zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`. |
| Dependências em produção | `npm audit --omit=dev --json` | `0` vulnerabilidades (`info: 0, low: 0, moderate: 0, high: 0, critical: 0`). |
| Travas da camada cliente | `src/core/integrationConfig.ts:15–22`, `src/core/clients.ts` | `CORE_INTEGRATION_CONFIG` congelado; `defaultCoreClient` = `DisabledCoreClient`; `RealCoreClient` travado (`activationAuthorized: false`, HTTPS-only); `MockCoreClient` proibido em produção. |

---

## 2. Achados de Segurança e Privacidade (Reais no Código)

### A-01 [Alta] — Contorno de permissão PII em `/athletes` (C14)
- **Arquivos:** `server/modules/athletes.ts:65–135, 155–182`, `server/security/rbac.ts:82–117`.
- **Evidência:**
  - `/people` exige `official:people:pii:read` / `official:people:pii:write`.
  - Porém `GET /athletes` e `GET /athletes/:id` fazem `JOIN people p` e retornam `p.person_code`, `p.full_name`, `p.birth_date`, `p.nationality` exigindo apenas **`official:read`**.
  - E `POST /athletes` aceita objeto `person` inline (incluindo `full_name`, `birth_date`, `nationality`, `document_code`) criando diretamente uma linha em `people` exigindo apenas **`official:write`**, sem exigir `official:people:pii:write`.
- **Impacto:** qualquer principal de leitura/escrita operacional acessa ou grava dados pessoais sem permissão específica de PII.

### M-04 [Média] — Exposição cruzada em `GET /game-isolation/records`
- **Arquivos:** `server/modules/game-isolation.ts:38–62`, `server/app.ts:49–67`.
- **Evidência:** `GET /game-isolation/records` (`game:sandbox:read`) consulta `SELECT * FROM entity_audit_log WHERE action = 'BLOCKED_GAME_WRITE'`. Quando acionada por `recordSecurityDenial`, a coluna `after_json` contém `ip`, `origin`, `path`, `actor` e `reason`.
- **Impacto:** um serviço do Knight League Game pode ler metadados operacionais/IPs de requisições bloqueadas que envolveram outros sistemas ou operadores.

### M-05 [Média] — Exposição de PII via `GET /rules/audit-log`
- **Arquivos:** `server/modules/rules.ts:203–239`, `server/modules/people.ts:136–142, 193–200`, `server/modules/athletes.ts:174–181, 219–225, 272–279`.
- **Evidência:** mutações de `person`/`athlete` gravam `full_name`, `display_name`, `birth_date` e `nationality` na tabela imutável `entity_audit_log`, e `GET /rules/audit-log` devolve `before`/`after` inteiros para qualquer principal com `official:audit:read`, mesmo sem `official:people:pii:read`.

### M-03 [Média] — Ordem do rate limiting e crescimento ilimitado de `Map`s
- **Arquivos:** `server/app.ts:84–105`, `server/security/http.ts:127–190`.
- **Evidência:** `createRateLimitMiddleware` é registrado na linha 84, **antes** de `createOptionalAuthMiddleware` (linha 96) e `createRequireAuthMiddleware` (linha 103). Logo `req.auth?.subject` é sempre `undefined`, e o limite sempre usa `ip:`. Além disso, `readBuckets` e `writeBuckets` não possuem teto de tamanho entre ciclos de limpeza.
- **Impacto:** usuários autenticados atrás de NAT compartilham o mesmo bucket por IP; enxurrada de IPs distintos pode elevar o consumo de memória.

### M-06 [Média] — Configuração de JWT e confiança em `principal.permissions`
- **Arquivos:** `server/security/auth.ts:83–218`, `server/security/rbac.ts:16–20`.
- **Evidência:**
  - `issuer` e `audience` são opcionais em `JwtHs256Options`; se omitidos, a verificação de `iss`/`aud` é ignorada silenciosamente.
  - `iat` não é verificado; `typ` aceita `undefined`; `jti` não possui lista de revogação/anti-replay.
  - Apenas verificação simétrica HS256 está implementada (sem RS256/ES256/JWKS para IdP externo).
  - `resolveEffectivePermissions` aceita `principal.permissions` direto do token além de `roleBindings` (seguro se o IdP for estrito, arriscado se o IdP emitir claims não mapeadas).

### M-07 [Média] — Normalização de cabeçalhos e caminho em `RealCoreClient`
- **Arquivos:** `src/core/clients.ts:46–49, 400–405`.
- **Evidência:**
  - `headers: { Accept, ..., ...(req.headers ?? {}), Authorization }` não remove eventual chave `authorization` em minúsculo de `req.headers`, podendo gerar cabeçalho duplicado/malformado.
  - `isOfficialDomainPath` verifica apenas `!clean.startsWith('/game-isolation')`; caminhos com `..` (ex.: `/game-isolation/../teams`) não são normalizados no cliente (o servidor continua protegendo com a Camada 1).

### B-01 [Baixa] — Ausência de CSP em rotas HTML/SPA
- **Arquivos:** `server/security/http.ts:21–28`, `server/app.ts:77`.
- **Evidência:** o cabeçalho `Content-Security-Policy` é adicionado apenas quando `isApiRoute === true`. Rotas HTML servidas pelo Express em produção não possuem CSP.

### B-03 [Baixa] — Registro de erro bruto na inicialização
- **Arquivos:** `server.ts:47`.
- **Evidência:** `console.error('Falha ao iniciar Knight League Core:', err)` pode imprimir mensagem e stack trace completo em falha de bootstrap (em rotas HTTP, `server/lib/errors.ts:135` imprime apenas `err.name`, o que é seguro).

### B-04 [Baixa] — Inspeção declarativa rasa em `isKnightLeagueGameSource`
- **Arquivos:** `server/lib/validators.ts:95–123`.
- **Evidência:** checa apenas propriedades de primeiro nível do body (`data_source`, `source`, `origin`, `source_system`) e verifica `KL_GAME` com igualdade exata (`===`) em vez de `includes`. A Camada 1 autenticada continua impedindo acesso de principais do Game.

---

## 3. Evidência Empírica — Auditoria de Telemetria e LGPD

Sonda executada via `node --no-warnings --import tsx -e ...` usando **exclusivamente dados fictícios** (nenhum dado pessoal real foi registrado).

| Campo / Vetor testado (fictício) | `server/security/sanitize.ts` | `src/core/telemetry.ts` | Situação |
|---|---|---|---|
| `document_code` | `[REDACTED]` | `[REDACTED]` | OK |
| `authorization` | `[REDACTED]` | `[REDACTED]` | OK |
| `cookie` | `[REDACTED]` | `[REDACTED]` | OK |
| `password` | `[REDACTED]` | `[REDACTED]` | OK |
| `secret` | `[REDACTED]` | `[REDACTED]` | OK |
| `api_key` | `[REDACTED]` | `[REDACTED]` | OK |
| `full_name` (`"Pessoa Ficticia"`) | `"Pessoa Ficticia"` | `"Pessoa Ficticia"` | **VAZOU (Alta)** |
| `birth_date` (`"1990-01-01"`) | `"1990-01-01"` | `"1990-01-01"` | **VAZOU (Alta)** |
| `email` (`"ficticio@example.invalid"`) | `"ficticio@example.invalid"` | `"ficticio@example.invalid"` | **VAZOU (Alta)** |
| `phone` (`"+55 11 90000-0000"`) | `"+55 11 90000-0000"` | `"+55 11 90000-0000"` | **VAZOU (Alta)** |
| Objeto/array aninhado (`nested.arr[0].email`, `full_name`) | Valores preservados | Valores preservados | **VAZOU (Alta)** |
| `Bearer` no meio de texto (`"Falha com Bearer embedded.jwt.value no texto"`) | Texto preservado | Texto preservado | **VAZOU (Alta)** |
| URL com query em string livre (`"https://...?email=...&token=..."`) | URL completa preservada | URL completa preservada | **VAZOU (Alta)** |
| `sanitizePathForLog('/people/123?email=...&token=...')` | N/A | `/people/123` | OK |
| `createBufferedEventLogger` campo `code` (`"Bearer embedded_in_code"`) | N/A | `"Bearer embedded_in_code"` | **VAZOU (Alta)** |
| Instância `Error` (`err_obj: new Error(...)`) | `{}` | `{}` | **Perda de metadata / sem tratamento explícito** |
| `recordAuditLog` campos `actor` e `reason` (`server/lib/audit.ts:29–31`) | Não passam por `sanitizeForAudit` | N/A | **Gap de defesa em profundidade** |

---

## 4. Nota sobre `CORE_INTEGRATION_CONFIG`
Durante toda a auditoria, a configuração permaneceu imutável (`Object.freeze`) com:
- `baseUrl: null`
- `integrationEnabled: false`
- `readOperationsEnabled: false`
- `writeOperationsEnabled: false`
- `allowGameWritesToOfficialDomains: false`
