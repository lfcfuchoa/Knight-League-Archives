# Arquitetura de Segurança — Knight League Core (Missão 02.8-A)

## 1. Visão Geral

Na Missão 02.8-A o Knight League Core recebeu uma camada de segurança em profundidade, sem dependências externas adicionais, mantendo **integração frontend/Core desativada** (`baseUrl: null`, `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`).

## 2. Pipeline de Proteção HTTP (`server/app.ts`)

Ordem exata de execução em `/api/v1/*`:

1. `trust proxy` desabilitado por padrão (`TRUST_PROXY=false`).
2. `createHttpsRedirectMiddleware` — redireciona HTTP → HTTPS (`308`) somente em `NODE_ENV=production` com `FORCE_HTTPS_REDIRECT=true` e proxy confiável.
3. `createSecurityHeadersMiddleware` — aplica `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` (API), `Permissions-Policy`, `CSP: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `Cache-Control: no-store` e `Strict-Transport-Security` somente quando `ENABLE_HSTS=true` e `req.secure === true`.
4. `createMethodGuardMiddleware` — permite apenas `GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`, `HEAD` (demais retornam `405 METHOD_NOT_ALLOWED`).
5. `createCorsMiddleware` — allowlist explícita (`ALLOWED_ORIGINS`); bloqueia `*` (wildcard) e rejeita origens não autorizadas com `403 CORS_ORIGIN_DENIED`.
6. `express.json({ limit: '256kb' })` — limite de payload configurável (`JSON_BODY_LIMIT`); excesso retorna `413 PAYLOAD_TOO_LARGE` e JSON inválido retorna `400 INVALID_JSON`.
7. `createRateLimitMiddleware` — janela deslizante em memória com baldes separados para leitura (`120 req/min`) e escrita (`30 req/min`), chaveados por `req.auth.subject` ou IP.
8. `/api/v1/health` — retorna payload mínimo (`service`, `status`, `timestamp`) sem autenticação; contagens internas e `guards` são retornados apenas para principal autenticado com `official:read`.
9. `createRequireAuthMiddleware` — **negar por padrão** (`401 TOKEN_MISSING` ou `503 AUTH_PROVIDER_NOT_CONFIGURED` enquanto não houver IdP oficial).
10. `createSourceIsolationMiddleware` — isolamento em duas camadas entre Campeonato Oficial e Knight League Game.
11. `createAuthorizationMiddleware` — RBAC **negar por padrão** (`403 FORBIDDEN_INSUFFICIENT_PERMISSION`).
12. `errorMiddleware` — remove detalhes internos do SQLite (`detail: msg`) das respostas HTTP, sem expor stack traces ou caminhos de arquivo.

## 3. Isolamento Campeonato Oficial vs. Knight League Game

- **Camada 1 (não falsificável)**: verifica `req.auth.system` derivado exclusivamente da identidade autenticada no servidor. Se `KNIGHT_LEAGUE_GAME`, bloqueia imediatamente qualquer acesso a domínios oficiais com `403 GAME_SOURCE_FORBIDDEN` — mesmo com `X-Source-System: OFFICIAL_MANUAL` ou claim `admin:system`.
- **Camada 2 (defesa em profundidade)**: preserva `isKnightLeagueGameSource(req, req.body)` para bloquear tentativas de envio de sinais do Game em mutações oficiais (`403 GAME_RESULT_OVERWRITE_FORBIDDEN`).
- **Camada 3 (SQLite)**: `CHECK (data_source IN ('OFFICIAL_MANUAL', 'OFFICIAL_IMPORT'))` em `matches` e `stat_records`, tabela isolada `game_simulation_records` e triggers imutáveis em `entity_audit_log`.

## 4. Segurança do Banco de Dados SQLite

- `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`.
- Permissões restritivas `0o600` aplicadas ao arquivo SQLite em `openDatabase`.
- **Migração aditiva e reversível `1.0.1-security-triggers`**: adiciona `trg_match_competition_modality_update` (`BEFORE UPDATE ON matches`) garantindo consistência entre `matches.modality_id` e `competitions.modality_id`. Reversível com `DROP TRIGGER IF EXISTS trg_match_competition_modality_update;`.
- **Auditoria imutável e sanitizada**: `recordAuditLog` aplica `sanitizeForAudit` recursivamente (redige chaves `token`, `secret`, `password`, `authorization`, `cookie`, `credential`, `api_key`, `document_code`).

## 5. Módulos Criados

- `server/security/types.ts`
- `server/security/sanitize.ts`
- `server/security/config.ts`
- `server/security/auth.ts`
- `server/security/rbac.ts`
- `server/security/isolation.ts`
- `server/security/http.ts`
