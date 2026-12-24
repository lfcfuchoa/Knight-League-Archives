# Matriz de Rastreabilidade de Contratos — C01 a C16

Documento de fechamento da **Missão 02.6** do Knight League Core.
Princípio: um item só é marcado como **`Resolvido`** quando a correção ou harmonização está comprovada no repositório sem depender de decisão externa ou alteração fora do escopo autorizado.

| ID | Descrição | Evidência | Responsável | Dependência | Status | Critério de resolução |
| --- | --- | --- | --- | --- | --- | --- |
| **C01** | Apenas 1 operação possuía schema de resposta de sucesso detalhado no OpenAPI anterior | `docs/openapi.yaml` (65/65 operações com DTOs específicos, zero `GenericEnvelope`/`GenericListEnvelope`); validado por `tests/contract.test.ts` | Engenharia Backend | Nenhuma | **Resolvido** | 65/65 operações possuem schema `2xx` concreto e compatível com respostas HTTP reais |
| **C02** | Apenas 4 operações POST/PATCH possuíam `requestBody` no OpenAPI anterior | `docs/openapi.yaml` (35/35 operações `22 POST + 13 PATCH` com `requestBody` e `example`); validado por `tests/contract.test.ts` | Engenharia Backend | Nenhuma | **Resolvido** | Todas as 35 operações de escrita possuem `requestBody` tipado, obrigatoriedade, limites e exemplos reais |
| **C03** | Ausência de `operationId` nas 65 operações | `docs/openapi.yaml` (65 `operationId` únicos) e `docs/API_DOCUMENTATION.md` (mesmos 65 IDs); validado por `tests/contract.test.ts` | Engenharia Backend | Nenhuma | **Resolvido** | 65 `operationId` presentes, únicos e idênticos entre OpenAPI e documentação textual |
| **C04** | Divergência entre 14 tags no OpenAPI e 15 módulos Express | `docs/openapi.yaml` (`tags:` lista exatamente 15 tags, 1 por arquivo em `server/modules/*.ts`) | Engenharia Backend | Nenhuma | **Resolvido** | 15 tags mapeadas 1:1 com os 15 módulos Express reais |
| **C05** | `GET /api/v1/docs` listava apenas 34 de 65 endpoints | `server/modules/docs.ts` (`DATA_MODEL_DOCS.endpoints` expandido para 65 rotas reais); validado por `tests/contract.test.ts` | Engenharia Backend | Nenhuma | **Resolvido** | `GET /api/v1/docs` retorna exatamente as 65 combinações método+caminho montadas no Express |
| **C06** | `docs/API_DOCUMENTATION.md` documentava `400 ENDPOINT_NOT_FOUND` em vez de `404` | `docs/API_DOCUMENTATION.md` atualizado para `404 ENDPOINT_NOT_FOUND` alinhado a `server/app.ts`; validado por `tests/contract.test.ts` | Engenharia Backend | Nenhuma | **Resolvido** | Documentação textual e resposta HTTP real retornam `404 ENDPOINT_NOT_FOUND` |
| **C07** | Flags `INTEGER (0\|1)` vs `boolean` (3 sub-objetos brutos) | `docs/openapi.yaml` (`RawAthleteProfile`, `RawPersonPresidency`, `AthleteRosterHistoryItem`), `docs/API_DOCUMENTATION.md` e `docs/DATA_MODEL.md` | Engenharia Backend | Autorização para alterar serialização em `people.ts` e `athletes.ts` | **Parcial (documentado; pendente no código)** | Converter `draft_eligible`, `is_current` e `is_active` para `boolean` nos 3 sub-objetos e remover exceções do OpenAPI |
| **C08** | Serialização dupla `*_json` + objeto parseado (e `before` ausente em `blockedAttempts[]`) | `docs/openapi.yaml` (`BlockedAttemptItem` e DTOs com `*_json`), `docs/API_DOCUMENTATION.md`, `docs/DATA_MODEL.md` | Engenharia Backend + Produto/Frontend | Decisão sobre remover `*_json` na v2 e adicionar `before` parseado em `blockedAttempts[]` | **Parcial (documentado; pendente decisão de API)** | Definir política de versão (manter `*_json` ou deprecar) e padronizar `blockedAttempts[].before` |
| **C09** | Mistura de datas civis (`YYYY-MM-DD`), UTC ISO-8601 e offset opcional sem normalização | `docs/openapi.yaml` (`IsoDateOrTimestamp`), `docs/API_DOCUMENTATION.md`, `docs/DATA_MODEL.md` | Engenharia Backend + Negócio | Definição de política oficial de timezone | **Parcial (documentado; pendente política)** | Formalizar timezone padrão e normalizar datas em `validators.ts` se aprovado |
| **C10** | Envelopes heterogêneos (`{data,total}`, `{data}`, `{deleted:true}`, raiz `health`/`docs`, `game-isolation/records`) | `docs/openapi.yaml` e `docs/API_DOCUMENTATION.md` documentam cada envelope exato | Engenharia Backend | Nenhuma (sem quebra de contrato atual) | **Resolvido (documentalmente)** | Cada rota declara exatamente o envelope real retornado; cliente não precisa deduzir estrutura |
| **C11** | `stat_metric_definitions.entity_scope` aceita `MATCH_PARTICIPANT`, mas `stat_records.entity_type` aceita apenas `ATHLETE \| TEAM` (e não valida `entity_scope` nem `entity_id`) | `server/db/schema.ts`, `server/modules/ratings-stats.ts`, `docs/openapi.yaml` (`StatEntityScope`), `docs/DATA_MODEL.md` | Negócio + Engenharia Backend | Decisão oficial sobre estatísticas por participante de partida + missão de correção DDL/backend | **Pendente** | Alinhar `entity_scope`, `entity_type` e validação referencial polimórfica de `entity_id` em `schema.ts` e `ratings-stats.ts` |
| **C12** | Associação de competições às identidades **QUALIFIER**, **MAJOR** e **THE CROWN** indefinida | `docs/openapi.yaml` (`Competition`), `docs/API_DOCUMENTATION.md`, `docs/DATA_MODEL.md` | Direção / Negócio Knight League | Regulamento oficial das competições | **Pendente** | Definir formalmente enum/tabela/relacionamento das categorias oficiais e versionar nova migração + OpenAPI |
| **C13** | Critérios de classificação, desempate e progressão de chaveamento ausentes | `standings_rule_json` livre em `competition_groups`; notas em `docs/openapi.yaml` e `docs/API_DOCUMENTATION.md` | Direção / Negócio Knight League | Regulamento oficial por modalidade | **Pendente** | Publicar regras aprovadas por modalidade e definir schema tipado de `standings_rule` e progressão |
| **C14** | Política de privacidade/audiência para dados pessoais (`document_code`, `birth_date`, `full_name`) | `docs/openapi.yaml` (`Person`), `docs/API_DOCUMENTATION.md`, `docs/DATA_MODEL.md` | Negócio / Jurídico / Segurança | Política LGPD/privacidade + definição de Auth/RBAC | **Pendente** | Implementar autenticação/RBAC e mascaramento/segregação de PII em `/people` e `/athletes` |
| **C15** | Cores, logos e identidade visual oficial das 48 equipes ausentes | `docs/openapi.yaml` (`Team`), `docs/API_DOCUMENTATION.md`, `docs/DATA_MODEL.md` | Direção / Design Knight League | Manual de identidade visual oficial das 48 equipes | **Pendente** | Definir campos oficiais de branding/assets (ou CDN externo) e versionar schema + OpenAPI |
| **C16** | Divergências residuais de validação, comportamento e segurança (F1–F10 da Missão 02.5) | `docs/openapi.yaml` (`UpdateCompetitionRequest`, `UpdatePersonRequest`, `swapDraftPicks`), `docs/API_DOCUMENTATION.md` | Engenharia Backend + Infra/Segurança | Autorização para missão de correção backend + decisões de produção | **Pendente** | Resolver F2–F10 em missão dedicada (ver lista abaixo) e implantar HTTPS, Auth/RBAC, CORS, rate limit e auditoria de segurança |

---

## Lista de Decisões Pendentes (Negócio / Externas / Segurança)

1. **Identidades de competição (`C12`)**: como vincular competições a **QUALIFIER**, **MAJOR** e **THE CROWN**.
2. **Classificação e chaveamentos (`C13`)**: regras de pontuação, desempate e avanço entre fases por modalidade.
3. **Estatísticas de `MATCH_PARTICIPANT` (`C11`)**: se `stat_records` passará a aceitar `MATCH_PARTICIPANT` ou se o valor será removido de `stat_metric_definitions.entity_scope`.
4. **Privacidade / PII (`C14`)**: quem pode visualizar/editar `document_code`, `birth_date` e `full_name` (endpoints públicos vs. restritos).
5. **Branding oficial das 48 equipes (`C15`)**: cores, logos, siglas finais e hospedagem de ativos visuais.
6. **Segurança e ambiente de produção (`C16`)**: URL HTTPS oficial, mecanismo de autenticação/RBAC, credenciais entre serviços (`Knight League Game`), CORS, rate limiting e auditoria de segurança antes de liberar acesso ao Lovable.
7. **Evolução de serialização (`C08` / `C09`)**: política de timezone para `optionalDate` e eventual remoção de `*_json` em uma futura `v2` da API.

## Lista de Contratos Ainda Incompletos / Limitações Conhecidas do Backend

- **Schemas JSON internos livres** (`JsonObjectNullable`): `match_format_schema`, `standings_rule`, `result_payload`, `score_summary`, `rules_payload`, `metadata` e `payload` não possuem estrutura interna fixa porque as regras finais das 12 modalidades ainda estão pendentes.
- **3 sub-objetos com flags `0 | 1` (`C07`)**: `GET /people/:id` (`athlete_profile.draft_eligible`, `presidencies[].is_current`) e `GET /athletes/:id` (`roster_history[].is_active`).
- **`blockedAttempts[]` sem `before` parseado (`C08`)** em `GET /game-isolation/records`.
- **Diferença de campos em presidentes**: `GET /teams/:id` omite `person_code` em `presidents[]`, enquanto `GET /teams/:id/presidents` e `GET /presidents` retornam `person_code`.
- **Paginação ausente**: `ratings/snapshots` (200), `stats/records` (200), `rules/audit-log` (padrão 80, máx. 300) e `game-isolation/records` (100 registros / 50 bloqueios) não oferecem cursor/offset.
- **Divergências residuais de validação (`C16`)**:
  - `competitions.rule_version_id: ""` gera erro de lookup em vez de `null`;
  - `ratings-stats` trata `""` em FKs opcionais como `null` em alguns caminhos;
  - `stats/records` com `{ value_numeric: null, value_text: null }` pode contornar `STAT_VALUE_REQUIRED`;
  - `competitions.rule_version_id` resolve apenas por `id` (vs. `id` ou `code` em `ratings-stats`);
  - `start_date > end_date` não é bloqueado em `seasons`/`competitions`;
  - `UpdatePersonSchema` aceita `person_code`, mas o `UPDATE` SQL em `server/modules/people.ts` não o persiste;
  - `POST /draft/:year/swap` troca `current_team_id`, mas não atualiza `status` para `'TRADED'`;
  - `rosters` não reverte automaticamente `athletes.status` ao desativar o último vínculo ativo e não possui trigger SQL cruzado entre elencos;
  - `rating_snapshots` e `stat_records` não validam existência de `entity_id` polimórfico nem correspondência com `entity_scope`;
  - `X-Source-System` / `X-Origin-System` são declarativos até existir autenticação de serviço;
  - Repositório local sem `.git` (sem hash de commit verificável neste ambiente).
