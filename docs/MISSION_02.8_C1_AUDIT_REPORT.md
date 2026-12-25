# Relatório Principal de Auditoria Técnica — Missão 02.8-C.1

> **Escopo:** Auditoria diagnóstica pré-correção (somente leitura sobre código-fonte e testes).  
> **Integração real:** **DESATIVADA** (`baseUrl: null`, `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`, `allowGameWritesToOfficialDomains: false`).  
> **Documentos complementares:** `MISSION_02.8_C1_SECURITY_AUDIT.md`, `MISSION_02.8_C1_CONTRACT_GAP_ANALYSIS.md`, `MISSION_02.8_C1_VISUAL_VALIDATION_STATUS.md`, `MISSION_02.8_C1_RECOMMENDED_FIXES.md`.

---

## 1. Resumo Executivo

A auditoria independente inspecionou o código real de `server/`, `src/core/`, `src/league/`, `server.ts`, `index.html`, `.env.example`, `docs/openapi.yaml` e `docs/CONTRACT_MATRIX_C01_C16.md`, além de executar provas empíricas com dados fictícios, auditoria de dependências e todas as 5 suítes de testes.

- **A base estrutural está íntegra e preservada**: autenticação e RBAC negam por padrão, isolamento em duas camadas entre Campeonato e Knight League Game está ativo, não há segredos/tokens no repositório, não há uso de `localStorage`/`sessionStorage` ou DOM sinks perigosos, `npm audit --omit=dev` retornou **0 vulnerabilidades**, **48/48 testes passaram**, `tsc --noEmit` e `npm run build` passaram.
- **Entretanto, a inspeção direta do código revelou lacunas técnicas reais** que estavam mascaradas pela documentação anterior e precisam ser corrigidas antes de qualquer homologação/integração (na Missão 02.8-C.2):
  1. **Alta — RBAC/PII em `/athletes` (C14):** `GET /athletes` e `GET /athletes/:id` retornam `full_name`, `birth_date` e `nationality` exigindo apenas `official:read`, e `POST /athletes` permite criar registros em `people` (incluindo `document_code`) exigindo apenas `official:write`, contornando `official:people:pii:read`/`write`.
  2. **Alta — Sanitização LGPD incompleta (`server/security/sanitize.ts` e `src/core/telemetry.ts`):** `full_name`, `birth_date`, `email`, `phone`, `Bearer <token>` embutido no meio de strings, URLs com query string dentro de campos de texto e `event.code` no logger em buffer **não** são redigidos (comprovado empiricamente com dados fictícios).
  3. **Média — HTTP 429 mascarado como `"Aguardando documentação oficial"` e `Retry-After` descartado:** `src/core/states.ts` classifica `429` como `UNAVAILABLE`, e `DataStatePanel` renderiza o aviso institucional de documentação pendente em vez de limite excedido. `CoreApiError` e os clientes HTTP não extraem `Retry-After`.
  4. **Média — `GET /health` incompatível com resposta mínima pública:** `coreServices.health.get()` valida `CoreHealthSchema` (completo), falhando com `CONTRACT_ERROR` ao receber o payload mínimo `{ service, status, timestamp }` retornado para chamadores sem `official:read`.
  5. **Média — Rate limiting executado antes da autenticação em `server/app.ts`:** `req.auth?.subject` é sempre `undefined` no rate limiter, impedindo controle por usuário autenticado; `Map`s de buckets não têm limite máximo de chaves.
  6. **Média — Exposição cruzada em `GET /game-isolation/records`:** retorna linhas brutas de `entity_audit_log` (`BLOCKED_GAME_WRITE`) ao chamador `game:sandbox:read`, podendo expor `ip`, `origin` e `actor` de operadores oficiais.
  7. **Média — `JwtHs256AuthProvider` com `issuer`/`audience` opcionais e `principal.permissions` aceito diretamente do token.**
  8. **Média — Ausência de navegador real no ambiente:** validação visual desktop/tablet/mobile permanece pendente (não confundir SSR com inspeção visual real).

---

## 2. Estado do Versionamento

| Item | Evidência verificada |
|---|---|
| Branch atual | `main` |
| Commit atual (`HEAD`) | `206cc2c10f6318a52abb4db1fe77f6c35bc428e0` (Missão 02.8-B) |
| Working tree pré-auditoria | Limpo (zero alterações posteriores à Missão 02.8-B) |
| Marco Missão 02.7 (Frontend) | Presente: `798ef3f37344fe2a9d5da7b1d80f17b25622d7b9` / tag `knight-league-missao-02.7` (`b26f4d4d...`) |
| Marco Missão 02.8-A (Segurança Core) | Presente: `008b48c1cf92c34ca84db17bd10388c23fd7d5b1` / tag `knight-league-missao-02.8-a` (`2e4315c6...`) |
| Marco Missão 02.8-B (Integração) | Presente: `206cc2c10f6318a52abb4db1fe77f6c35bc428e0` / tag `knight-league-missao-02.8-b` (`08f1e924...`) |
| Tags de recuperação anteriores | `pre-missao-02.8-a` (`c5a3b24e...`), `pre-missao-02.8-b` (`859def88...`) |
| Novo ponto de recuperação criado | `pre-missao-02.8-c1` (`03b9e2be73fc2b06841bed27c95cb8ef010ab457`) apontando para `206cc2c` |
| Configuração de integração | `baseUrl: null`, `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`, `allowGameWritesToOfficialDomains: false` (imutável) |

Nenhuma tag ou commit anterior foi sobrescrito.

---

## 3. Resultado Consolidado por Área Auditada

| Área | Status | Principais achados | Documento detalhado |
|---|---|---|---|
| Integridade e versionamento | **OK** | Todos os marcos intactos; working tree limpo antes dos relatórios | Este relatório (§2) |
| Segurança e autenticação | **Com ressalvas** | Bypass RBAC/PII em `/athletes`, rate-limit pré-auth, exposição em `blockedAttempts`, `issuer`/`audience` opcionais, header `authorization` case-sensitive em `RealCoreClient`, sem CSP em rotas HTML | `MISSION_02.8_C1_SECURITY_AUDIT.md` |
| Telemetria e LGPD | **Com lacunas (Alta)** | `full_name`, `birth_date`, `email`, `phone`, `Bearer` no meio de strings, URLs com query e `event.code` não são redigidos; `input.reason`/`actor` gravados sem sanitizar | `MISSION_02.8_C1_SECURITY_AUDIT.md` (§3) |
| Estados de comunicação e HTTP 429 | **Inconsistência confirmada (Média)** | `429` mapeado como `UNAVAILABLE` → renderiza "Aguardando documentação oficial"; `Retry-After` descartado | `MISSION_02.8_C1_CONTRACT_GAP_ANALYSIS.md` (§3) |
| Endpoint `GET /health` | **Inconsistência confirmada (Média)** | `health.get()` exige schema completo e falha contra payload mínimo público; `pendingRegulationsLocked: false` diverge dos fixtures (`true`) | `MISSION_02.8_C1_CONTRACT_GAP_ANALYSIS.md` (§4) |
| Matriz C07–C16 + 12 GETs + 36 escritas | **Pendentes classificados** | C07–C09, C11–C16 classificados entre pendência técnica, contrato oficial, decisão institucional e validação externa | `MISSION_02.8_C1_CONTRACT_GAP_ANALYSIS.md` (§1–§2) |
| Validação visual e funcional | **Limitada pelo ambiente** | Nenhum navegador headless instalado no container; SSR validado não substitui inspeção visual real | `MISSION_02.8_C1_VISUAL_VALIDATION_STATUS.md` |

---

## 4. Resumo de Problemas Encontrados e Gravidade

| ID | Gravidade | Problema | Arquivos envolvidos |
|---|---|---|---|
| **A-01** | **Alta** | `GET /athletes`, `GET /athletes/:id` e `POST /athletes` (criação inline de `people` com `document_code`) expõem/gravam PII exigindo apenas `official:read`/`official:write`, contornando `official:people:pii:read`/`write`. | `server/modules/athletes.ts`, `server/security/rbac.ts` |
| **A-02** | **Alta** | Sanitizadores (`sanitizeForAudit` e `sanitizeTechnicalMetadata`) não redigem `full_name`, `birth_date`, `email`, `phone`, tokens `Bearer` embutidos no meio de texto, URLs com query em strings livres nem `event.code`; `entity_audit_log` é imutável, agravando risco LGPD. | `server/security/sanitize.ts`, `server/lib/audit.ts`, `src/core/telemetry.ts`, `server/modules/people.ts` |
| **M-01** | **Média** | HTTP `429` classificado como `UNAVAILABLE` em `src/core/states.ts` e exibido como `"Aguardando documentação oficial"` em `DataStatePanel`; cabeçalho `Retry-After` descartado. | `src/core/states.ts`, `src/core/integrationConfig.ts`, `src/core/clients.ts`, `src/core/httpClient.ts`, `src/league/components/LeaguePage.tsx` |
| **M-02** | **Média** | `coreServices.health.get()` valida apenas `CoreHealthSchema` (completo) e quebra com `CONTRACT_ERROR` diante do payload mínimo público de `GET /health`. Além disso, `server/modules/health.ts` retorna `pendingRegulationsLocked: false` enquanto os testes usam `true`. | `src/core/services.ts`, `src/core/validators.ts`, `server/modules/health.ts`, `tests/frontend.test.ts`, `tests/integration.test.ts` |
| **M-03** | **Média** | `createRateLimitMiddleware` roda antes de `createRequireAuthMiddleware` (sempre cai em `ip:`), e `readBuckets`/`writeBuckets` não têm limite máximo de cardinalidade. | `server/app.ts`, `server/security/http.ts` |
| **M-04** | **Média** | `GET /game-isolation/records` retorna linhas de `entity_audit_log` (`BLOCKED_GAME_WRITE`) ao principal `game:sandbox:read`, potencialmente expondo `ip`, `origin` e `actor` oficiais. | `server/modules/game-isolation.ts`, `server/app.ts` |
| **M-05** | **Média** | `GET /rules/audit-log` retorna `before`/`after` brutos de `person`/`athlete` para `official:audit:read`, mesmo sem `official:people:pii:read`. | `server/modules/rules.ts`, `server/security/rbac.ts` |
| **M-06** | **Média** | `JwtHs256AuthProvider` torna `issuer` e `audience` opcionais (pula checagem se omitidos) e não suporta ainda RS256/ES256/JWKS; `rbac.ts` honra `principal.permissions` do token sem allowlist de claims por emissor. | `server/security/auth.ts`, `server/security/rbac.ts` |
| **M-07** | **Média** | `RealCoreClient` mescla `req.headers` preservando caixa (risco de enviar `authorization` minúsculo junto com `Authorization`), e `isOfficialDomainPath` usa `startsWith('/game-isolation')` sem normalizar `..`. | `src/core/clients.ts` |
| **B-01** | **Baixa** | Rotas HTML/SPA não recebem cabeçalho `Content-Security-Policy` (apenas rotas `/api/v1/*`). | `server/security/http.ts`, `server/app.ts` |
| **B-02** | **Baixa** | `useCoreQuery.ts` fixa `dataSource: 'OFFICIAL_CORE'` em sucesso (atualmente inalcançável enquanto `canQuery === false`, mas arriscado se ativado com mock). | `src/core/useCoreQuery.ts` |
| **B-03** | **Baixa** | `server.ts` registra objeto `err` bruto no `console.error` em falha de inicialização; `Error` em `sanitizeForAudit` vira `{}`. | `server.ts`, `server/security/sanitize.ts`, `src/core/telemetry.ts` |
| **B-04** | **Baixa** | `isKnightLeagueGameSource` não inspeciona objetos aninhados no payload e verifica `KL_GAME` por igualdade exata. | `server/lib/validators.ts` |

---

## 5. Testes e Evidências Executados

Comparação com a referência anterior (48/48 aprovados):

| Comando / Ferramenta | Suites | Testes | Pass | Fail | Skipped | Duração |
|---|---:|---:|---:|---:|---:|---:|
| `node --no-warnings --import tsx --test tests/core.test.ts` | 1 | 12 | 12 | 0 | 0 | 2075.7 ms |
| `node --no-warnings --import tsx --test tests/contract.test.ts` | 2 | 5 | 5 | 0 | 0 | 1459.4 ms |
| `node --no-warnings --import tsx --test tests/security.test.ts` | 2 | 8 | 8 | 0 | 0 | 1044.3 ms |
| `node --no-warnings --import tsx --test tests/frontend.test.ts` | 0 | 8 | 8 | 0 | 0 | 995.0 ms |
| `node --no-warnings --import tsx --test tests/integration.test.ts` | 5 | 15 | 15 | 0 | 0 | 1129.0 ms |
| **Total de testes automatizados** | **10** | **48** | **48** | **0** | **0** | — |
| `tsc --noEmit` (`lint_applet`) | — | — | OK | 0 | — | — |
| `npm run build` (`compile_applet`) | — | — | OK | 0 | — | — |
| `npm audit --omit=dev --json` | — | — | 0 vulns | 0 | — | — |

**Provas diagnósticas adicionais executadas:**
- Sonda LGPD/telemetria com dados estritamente fictícios (evidenciou vazamento de `full_name`, `birth_date`, `email`, `phone`, `Bearer` embutido, URL com query e `event.code`).
- Sonda `HTTP 429` + `renderToStaticMarkup(DataStatePanel)` (comprovou renderização de `"Aguardando documentação oficial"`).
- Sonda `GET /health` mínimo vs `CoreHealthSchema` (comprovou `CoreHealthMinimalSchema: true`, `CoreHealthSchema: false`).
- Verificação de navegador headless (`chromium`, `google-chrome`, `firefox`, `playwright`, `puppeteer`): todos ausentes no container.
- Varredura estática de segredos/DOM sinks/`localStorage`/`sessionStorage`: limpa.

---

## 6. Pendências Externas e Riscos Conhecidos

- **Externas (fora do código):** escolha e configuração do IdP oficial (issuer, audience, chaves assimétricas), domínio HTTPS oficial, `ALLOWED_ORIGINS`, ratificação oficial de `roleBindings`, política LGPD para `C14`, contratos `C11`/`C12`/`C13`/`C15`, política de timezone (`C09`), e validação visual em navegador real.
- **Riscos de regressão para a Missão 02.8-C.2:**
  - Alterar `IntegrationStatus` (novo estado `RATE_LIMITED`) exige atualizar `DataStatePanel`, `toLegacyQueryState` e testes de integração.
  - Restringir PII em `/athletes` pode quebrar clientes que esperem `full_name`/`birth_date` com apenas `official:read` (exige alinhamento com `C14`).
  - Adicionar `Content-Security-Policy` às rotas HTML deve permitir explicitamente `https://fonts.googleapis.com` e `https://fonts.gstatic.com` (ou migrar fontes para hospedagem local).
  - Mover/duplicar rate limit após autenticação exige manter um rate limit pré-auth por IP contra floods não autenticados.

---

## 7. Critérios para Avançar à Missão 02.8-C.2

1. Aprovação explícita desta auditoria e das correções priorizadas em `MISSION_02.8_C1_RECOMMENDED_FIXES.md`.
2. Definição de escopo da Missão 02.8-C.2 separando:
   - **Correções técnicas imediatas** (A-02 sanitizadores, M-01 HTTP 429 + `Retry-After`, M-02 `health.get` união discriminada, M-03 rate limit pré/pós-auth com cap, M-04 projeção mínima em `blockedAttempts`, M-07 normalização de headers/paths em `RealCoreClient`, B-01–B-04).
   - **Itens dependentes de decisão institucional** (A-01 / C14 política de campos em `/athletes` e `/rules/audit-log`, C11–C13, C15, IdP e `roleBindings`).
3. Manutenção obrigatória de `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`, `allowGameWritesToOfficialDomains: false` durante toda a Missão 02.8-C.2.

---

## 8. Veredito

**APROVADA COM RESSALVAS**

A auditoria diagnóstica foi concluída integralmente com evidências reais de código, sondas empíricas e regressão 48/48 limpa, mas identificou **2 achados de gravidade Alta** e **7 achados de gravidade Média** que devem ser tratados (e pendências externas fechadas) antes de qualquer ativação ou homologação. **Esta aprovação não autoriza produção nem avança automaticamente para a Missão 02.8-C.2.**
