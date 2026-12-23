# Knight League Core — Relatório de Testes

Execução realizada diretamente neste ambiente via `npm test` (`node --no-warnings --import tsx --test tests/core.test.ts`) e `npm run lint` (`tsc --noEmit`).
Ambiente: Node.js `v22.24.0`, banco SQLite isolado em memória (`:memory:`), servidor Express em porta efêmera (`127.0.0.1:0`).

## Resultado da Execução

| Métrica | Valor |
| --- | --- |
| Arquivo de testes | `tests/core.test.ts` |
| Total de testes executados | **7** |
| Testes aprovados | **7** |
| Testes reprovados | **0** |
| Ignorados / pendentes (`skipped` / `todo`) | **0** |
| Duração da suíte | `246.09 ms` (processo total `1222.61 ms`) |
| TypeScript (`npm run lint` / `tsc --noEmit`) | **Aprovado (0 erros)** |

## Testes Executados (Cobertura Real)

1. `semeia exatamente 12 modalidades, 48 equipes e 48 escolhas no Draft 2027 sem estatisticas inventadas` — **PASS** (`46.13 ms`). Verifica contagens exatas de seed, `statRecords === 0`, `ratingSnapshots === 0`, `simulationEnginesImplemented === false` e `gameResultsCanOverwriteOfficial === false`.
2. `cadastra, consulta e atualiza equipe preservando unicidade de codigo` — **PASS** (`51.72 ms`). Testa `POST /teams`, rejeição `409` para código duplicado e `PATCH /teams/:id`.
3. `gerencia presidentes com no maximo 1 mandato atual e historico preservado` — **PASS** (`18.10 ms`). Testa duas atribuições consecutivas em `team-01`, confirmando 2 registros históricos e apenas 1 `is_current = true`.
4. `valida posicoes por modalidade e impede atleta ativo duplicado na mesma modalidade/temporada` — **PASS** (`45.14 ms`). Testa posição de outra modalidade (`422 POSITION_MODALITY_MISMATCH`), vínculo válido (`201`) e duplicidade ativa em outra equipe na mesma modalidade/temporada (`409 ATHLETE_ALREADY_ROSTERED`).
5. `permite trade no Draft 2027 preservando original_team_id` — **PASS** (`5.44 ms`). Testa `PATCH /draft/picks/draft-2027-r1-p01`, verificando `original_team_id = team-01`, `current_team_id = team-05` e `was_traded = true`.
6. `cria competicao multi-formato e bloqueia sobrescrita automatica vinda do Knight League Game` — **PASS** (`43.03 ms`). Cria competição, fase, grupo e partida `SETS_BASED`; envia resultado com `X-Source-System: KNIGHT_LEAGUE_GAME` e valida bloqueio `403 GAME_RESULT_OVERWRITE_FORBIDDEN`; envia saída ao canal sandbox `/game-isolation/records` (`201`) e confirma que a partida oficial permaneceu `SCHEDULED` com `result_payload = null`.
7. `garante imutabilidade de versoes de regras travadas e encadeamento historico` — **PASS** (`18.51 ms`). Cria versão `ACTIVE` (`is_locked = true`), confirma rejeição `409 RULE_VERSION_LOCKED` em tentativa de edição direta, cria `v2` com `supersedes_version_id` e verifica registro de `BLOCKED_GAME_WRITE` em `/rules/audit-log`.

## Funcionalidades NÃO Testadas Automatizadamente (Lacunas)

Para total transparência técnica (auditoria Kimi):
- `people` (CRUD isolado via `/people`), `seasons` (CRUD via `/seasons`), `competitions` (inscrição de equipes em grupos via `/groups/:groupId/teams`), `matches` (gravação de resultado **oficial** válido em `/matches/:id/result` e `PATCH /matches/:id/status`).
- `rosters` (`PATCH /rosters/:id`, `PATCH /rosters/:id/entries/:entryId`, bloqueio `ROSTER_LOCKED`, `ROSTER_FULL` e `secondary_position_id` de outra modalidade).
- `draft` (`POST /draft/:year/picks`, `POST /draft/:year/swap`, bloqueio `ATHLETE_ALREADY_DRAFTED` e `DRAFT_PICK_LOCKED`).
- `ratings-stats` (todos os 8 endpoints — definições, snapshots, faixas `scale_min/scale_max` e bloqueio de origem Game nessas rotas).
- Triggers anti-`UPDATE` e anti-`DELETE` em `entity_audit_log` (presentes no DDL, ainda sem teste automatizado dedicado).
- Fluxos de UI React (`src/views/*`) não possuem testes E2E (Playwright/Cypress) nem testes de componente.
- Concorrência multi-processo e persistência após restart em volume real de produção.

## Problemas Conhecidos e Limitações Atuais

1. `node:sqlite` (`DatabaseSync`) é um recurso experimental no Node.js 22 (emite `ExperimentalWarning` sem `--no-warnings`).
2. `POST /api/v1/draft/:year/swap` permuta `current_team_id` entre duas escolhas sem alterar automaticamente `status` para `TRADED` (diferente de `PATCH /draft/picks/:pickId`).
3. `GET /api/v1/docs` expõe um resumo de 34 rotas, enquanto há **65 rotas** montadas (a documentação completa e fiel está em `docs/API_DOCUMENTATION.md` e `docs/openapi.yaml`).
4. Não há autenticação nem CORS configurados — integração direta via browser a partir do Lovable exigirá política de CORS e camada de autenticação aprovadas previamente.
5. `ratings-stats` e `entity_audit_log` ainda não possuem paginação por cursor (usam `LIMIT` fixo de 200 ou até 300).
