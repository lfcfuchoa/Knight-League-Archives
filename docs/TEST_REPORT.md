# Knight League Core — Relatório de Testes

Execução realizada diretamente neste ambiente após as correções da **Missão 02.4 (P1–P5)** via `npm test` (`node --no-warnings --import tsx --test tests/core.test.ts`), `npm run lint` (`tsc --noEmit`), build (`npm run build`) e instalação limpa (`npm ci` em diretório temporário isolado, sem `--legacy-peer-deps`).
Ambiente: Node.js `v22.24.0`, npm `10.9.9`, banco SQLite isolado em memória (`:memory:`), servidor Express em porta efêmera (`127.0.0.1:0`).

## Resultado da Execução

| Métrica | Valor |
| --- | --- |
| Arquivo de testes | `tests/core.test.ts` |
| Total de testes executados | **12** |
| Testes aprovados | **12** |
| Testes reprovados | **0** |
| Ignorados / pendentes (`skipped` / `todo`) | **0** |
| Duração da suíte | `335.90 ms` (processo total `1333.10 ms`) |
| Instalação limpa (`npm ci` sem `--legacy-peer-deps`) | **Aprovado** (`added 174 packages in 22s`, exit `0`) |
| TypeScript (`npm run lint` / `tsc --noEmit`) | **Aprovado (0 erros)** |
| Build (`npm run build`) | **Aprovado** (`Build succeeded - the applet is compiled`) |

## Testes Executados (Cobertura Real)

1. `semeia exatamente 12 modalidades, 48 equipes e 48 escolhas no Draft 2027 sem estatisticas inventadas` — **PASS** (`38.19 ms`). Verifica contagens exatas de seed, `statRecords === 0`, `ratingSnapshots === 0`, `simulationEnginesImplemented === false` e `gameResultsCanOverwriteOfficial === false`.
2. `cadastra, consulta e atualiza equipe preservando unicidade de codigo` — **PASS** (`43.41 ms`). Testa `POST /teams`, rejeição `409` para código duplicado e `PATCH /teams/:id`.
3. `gerencia presidentes com no maximo 1 mandato atual e historico preservado` — **PASS** (`14.49 ms`). Testa duas atribuições consecutivas em `team-01`, confirmando 2 registros históricos e apenas 1 `is_current = true`.
4. `valida posicoes por modalidade e impede atleta ativo duplicado na mesma modalidade/temporada` — **PASS** (`36.62 ms`). Testa posição de outra modalidade (`422 POSITION_MODALITY_MISMATCH`), vínculo válido (`201`) e duplicidade ativa em outra equipe na mesma modalidade/temporada (`409 ATHLETE_ALREADY_ROSTERED`).
5. `permite trade no Draft 2027 preservando original_team_id` — **PASS** (`4.66 ms`). Testa `PATCH /draft/picks/draft-2027-r1-p01`, verificando `original_team_id = team-01`, `current_team_id = team-05` e `was_traded = true`.
6. `cria competicao multi-formato e bloqueia sobrescrita automatica vinda do Knight League Game` — **PASS** (`50.83 ms`). Cria competição, fase, grupo e partida `SETS_BASED`; envia resultado com `X-Source-System: KNIGHT_LEAGUE_GAME` e valida bloqueio `403 GAME_RESULT_OVERWRITE_FORBIDDEN`; envia saída ao canal sandbox `/game-isolation/records` (`201`) e confirma que a partida oficial permaneceu `SCHEDULED` com `result_payload = null`.
7. `garante imutabilidade de versoes de regras travadas e encadeamento historico` — **PASS** (`19.56 ms`). Cria versão `ACTIVE` (`is_locked = true`), confirma rejeição `409 RULE_VERSION_LOCKED` em tentativa de edição direta, cria `v2` com `supersedes_version_id` e verifica registro de `BLOCKED_GAME_WRITE` em `/rules/audit-log`.
8. `garante idempotencia do seed e integridade referencial do banco` — **PASS** (`0.83 ms`). Reexecuta `seedInitialData(db)` confirmando `seeded === false` e contagens estáveis (12 modalidades, 48 equipes oficiais + 1 criada no teste 2, 48 picks, 1 temporada, 1 regra base), e valida `PRAGMA foreign_key_check` com **0 violações**.
9. `P2: bloqueia reativacao conflitante no elenco, respeita max_athletes e permite reativacao valida` — **PASS** (`42.10 ms`). Desativa entrada `e1`, ativa `e2` em outro elenco da mesma modalidade/temporada, confirma rejeição `409 ATHLETE_ALREADY_ROSTERED` ao tentar reativar `e1` mantendo `e1` inativo e `e2` ativo no SQLite, testa `422 ROSTER_FULL` quando `max_athletes = 1` está ocupado, e valida reativação permitida (`200`, `is_active: true`, `left_at: null`, status do atleta sincronizado para `CONTRACTED`).
10. `P3: rejeita campos imutaveis no PATCH de competicoes e valida rule_version_id` — **PASS** (`19.25 ms`). Confirma `400 VALIDATION_ERROR` ao enviar `code`, `modality_id` ou `season_id` (mantendo o registro intacto no banco), `404 RULE_VERSION_NOT_FOUND` para regra inexistente e atualização válida persistida com `rule-core-0-1-0`.
11. `P4: rejeita code e year imutaveis no PATCH de temporadas e persiste campos editaveis` — **PASS** (`21.53 ms`). Confirma `400 VALIDATION_ERROR` ao enviar `code` ou `year` (mantendo o registro intacto no banco) e atualização válida de `name`, `status`, `start_date`, `end_date` e `notes`.
12. `P5: retorna 404 semantico para FKs inexistentes e grava IDs canonicos em ratings-stats` — **PASS** (`28.58 ms`). Testa `modality_id`, `rule_version_id`, `season_id` e `match_id` inexistentes retornando HTTP `404` (`MODALITY_NOT_FOUND`, `RULE_VERSION_NOT_FOUND`, `SEASON_NOT_FOUND`, `MATCH_NOT_FOUND`) sem alterar contagem de linhas no SQLite; testa referências válidas por código (`MOD-01`, `CORE-RULES-0.1.0`, `S2027`, `match_code`) confirmando persistência dos IDs canônicos (`mod-01`, `rule-core-0-1-0`, `season-2027`, `match.id`).

## Funcionalidades NÃO Testadas Automatizadamente (Lacunas)

Para total transparência técnica (auditoria Kimi):
- `people` (CRUD isolado via `/people`), `competitions` (inscrição de equipes em grupos via `/groups/:groupId/teams`), `matches` (gravação de resultado **oficial** válido em `/matches/:id/result` e `PATCH /matches/:id/status`).
- `rosters` (`PATCH /rosters/:id`, bloqueio `ROSTER_LOCKED` e `secondary_position_id` de outra modalidade).
- `draft` (`POST /draft/:year/picks`, `POST /draft/:year/swap`, bloqueio `ATHLETE_ALREADY_DRAFTED` e `DRAFT_PICK_LOCKED`).
- `ratings-stats`: bloqueio `403 GAME_SOURCE_BLOCKED` e validações de escala (`scale_min/scale_max`) nessas rotas.
- Triggers anti-`UPDATE` e anti-`DELETE` em `entity_audit_log` (presentes no DDL, ainda sem teste automatizado dedicado).
- Fluxos de UI React (`src/views/*`) não possuem testes E2E (Playwright/Cypress) nem testes de componente.
- Concorrência multi-processo e persistência após restart em volume real de produção.

## Problemas Conhecidos e Limitações Atuais

1. `node:sqlite` (`DatabaseSync`) é um recurso experimental no Node.js 22 (emite `ExperimentalWarning` sem `--no-warnings`).
2. `POST /api/v1/draft/:year/swap` permuta `current_team_id` entre duas escolhas sem alterar automaticamente `status` para `TRADED` (diferente de `PATCH /draft/picks/:pickId`).
3. `GET /api/v1/docs` expõe um resumo de 34 rotas, enquanto há **65 rotas** montadas (a documentação completa e fiel está em `docs/API_DOCUMENTATION.md` e `docs/openapi.yaml`).
4. Não há autenticação nem CORS configurados — integração direta via browser a partir do Lovable exigirá política de CORS e camada de autenticação aprovadas previamente.
5. `ratings-stats` e `entity_audit_log` ainda não possuem paginação por cursor (usam `LIMIT` fixo de 200 ou até 300).
