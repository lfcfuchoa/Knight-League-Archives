# Relatório de Testes de Segurança — Knight League Core (Missão 02.8-A)

Este documento registra a cobertura da suíte `tests/security.test.ts` executada contra a pilha real Express + SQLite da Missão 02.8-A.

## 1. Cenários Cobertos

| Categoria | Cenário Verificado | Resultado Esperado |
| --- | --- | --- |
| Negação por padrão | `GET /api/v1/teams` sem token | `401 TOKEN_MISSING` |
| Negação por padrão | `GET /api/v1/docs` sem token | `401 TOKEN_MISSING` |
| Negação por padrão | `GET /api/v1/teams` com token arbitrário sem IdP configurado | `503 AUTH_PROVIDER_NOT_CONFIGURED` |
| Health mínimo | `GET /api/v1/health` sem token | `200` sem `counts` nem `guards` |
| Autenticação | Esquema `Basic`, JWT malformado, `alg: none`, assinatura inválida, `exp` expirado, `nbf` futuro, `iss` inválido, `aud` inválido, `sub` vazio | `401` com código específico |
| Autorização / RBAC | Função não configurada (`unconfigured_role`) | `403` |
| Autorização / RBAC | Leitor autorizado em `/teams` | `200` em `GET`, `403` em `POST`, `403` em `/people`, `403` em `/rules/audit-log` |
| Isolamento Game | Principal `KNIGHT_LEAGUE_GAME` tentando `GET /teams` e `POST /matches` com `X-Source-System: OFFICIAL_MANUAL`, `X-Actor: fake_admin` e `admin:system` | `403 GAME_SOURCE_FORBIDDEN` |
| Isolamento Game | Principal `KNIGHT_LEAGUE_GAME` no canal isolado `POST /game-isolation/records` | `201` (sem tocar dados oficiais) |
| Isolamento Game | Principal oficial enviando `X-Source-System: KNIGHT_LEAGUE_GAME` em `POST /matches` | `403 GAME_RESULT_OVERWRITE_FORBIDDEN` |
| CORS | Origem desconhecida | `403 CORS_ORIGIN_DENIED`, sem header `Access-Control-Allow-Origin` |
| CORS | Wildcard `*` em `parseAllowedOrigins` | Erro de configuração |
| CORS | Preflight `OPTIONS` de origem autorizada | `204` com origem exata |
| HTTP Hardening | Cabeçalhos `nosniff`, `no-referrer`, sem `x-powered-by`, `no-store`, `CSP default-src 'none'`, sem HSTS em HTTP | Confirmado |
| HTTP Hardening | Método `PUT` em `/teams` | `405 METHOD_NOT_ALLOWED` |
| HTTP Hardening | Payload JSON acima do limite configurado | `413 PAYLOAD_TOO_LARGE` |
| HTTP Hardening | Rate limiting excedido | `429 RATE_LIMIT_EXCEEDED` + `Retry-After` |
| Auditoria & Banco | Redação de `token`, `authorization`, `password`, `document_code` | `[REDACTED]` |
| Auditoria & Banco | Persistência de eventos negados (`AUTH_DENIED`, `ACCESS_DENIED`, `BLOCKED_GAME_WRITE`, `CORS_ORIGIN_DENIED`) | `>= 5` registros |
| Auditoria & Banco | `UPDATE`/`DELETE` em `entity_audit_log` | Bloqueado (`AUDIT_LOG_IMMUTABLE`) |
| Auditoria & Banco | Migração aditiva `1.0.1-security-triggers` | Presente em `schema_migrations` |

> Os resultados exatos de execução (com `npm ci`, `npm test`, contrato, segurança, frontend, `tsc --noEmit` e `npm run build`) constam no relatório final da entrega da Missão 02.8-A.

## 2. Notas sobre Testes Existentes

- `tests/core.test.ts` e `tests/contract.test.ts` passaram a utilizar uma chave **efêmera em memória** (`tests/_authHelper.ts`, `crypto.randomBytes(32)`), exclusivamente dentro do processo de teste, validando que todas as 65 operações continuam passando pela pilha real de autenticação, isolamento e RBAC.
- Nenhum segredo fixo ou modo de bypass foi adicionado ao código de produção (`server/`).
