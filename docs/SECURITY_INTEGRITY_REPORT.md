# Knight League Core — Relatório de Segurança e Integridade

Este relatório distingue claramente as proteções **efetivamente implementadas e verificadas no código** das **lacunas conhecidas** que exigem decisão arquitetural antes de uso em produção pública ou integração direta com o frontend externo (Lovable).

## 1. Proteções Implementadas (Confirmadas no Código)

| Requisito | Status | Mecanismo Real |
| --- | --- | --- |
| Separação Campeonato vs. Knight League Game | **Implementado** | Dados oficiais ficam em `matches`, `rating_snapshots`, `stat_records`. Dados do Game ficam exclusivamente em `game_simulation_records` via `/api/v1/game-isolation/records`. |
| Bloqueio de gravações indevidas do Game nos resultados oficiais | **Implementado (com ressalva abaixo)** | `isKnightLeagueGameSource(req, req.body)` bloqueia com HTTP `403` em `POST /matches`, `POST /matches/:id/result`, `PATCH /matches/:id/status`, `POST /ratings-stats/ratings/snapshots` e `POST /ratings-stats/stats/records`, gravando `BLOCKED_GAME_WRITE` em `entity_audit_log`. No banco, `CHECK (data_source IN ('OFFICIAL_MANUAL','OFFICIAL_IMPORT'))` em `matches` e `stat_records`. |
| Histórico imutável de auditoria | **Implementado** | Triggers `trg_audit_log_no_update` e `trg_audit_log_no_delete` impedem `UPDATE` e `DELETE` na tabela `entity_audit_log` diretamente no SQLite. |
| Integridade de equipes, modalidades, atletas e posições | **Implementado** | `PRAGMA foreign_keys = ON`; unicidade em códigos/slugs; `athletes.person_id` único (1:1); `rosters` único por `(team_id, modality_id, season_id)`; índice parcial `idx_roster_entries_active_unique`; checagem transacional em `POST` **e reativação `PATCH` (`is_active: true`)** impedindo atleta ativo em duas equipes na mesma modalidade/temporada (`409 ATHLETE_ALREADY_ROSTERED`) e respeitando `max_athletes` (`422 ROSTER_FULL`); triggers `trg_roster_entry_primary_position_modality_*` e `trg_match_competition_modality_insert`. |
| Histórico de presidências e Draft | **Implementado** | `team_presidents` mantém histórico de mandatos com índice único parcial `idx_team_presidents_one_current` (máximo 1 presidente ativo por equipe). `draft_picks` separa `original_team_id` e `current_team_id` para preservar origem em trades. |
| Versionamento de regras | **Implementado** | `rule_versions` suporta cadeia `supersedes_version_id`; trigger `trg_rule_versions_immutable_when_locked` impede alterar `title`, `version_tag`, `rules_payload_json` ou destravar versões com `is_locked = 1`. |
| Validação de entradas e SQL injection | **Implementado** | Schemas Zod em todos os endpoints de escrita (incluindo `.strict()` em `PATCH /competitions/:id` e `PATCH /seasons/:id` rejeitando explicitamente campos imutáveis com HTTP `400 VALIDATION_ERROR`); pré-validação semântica de FKs retornando HTTP `404` em `ratings-stats` com persistência de IDs canônicos; limite de `1mb` no body JSON; 100% das consultas SQLite usam prepared statements parametrizados (`?`); `x-powered-by` desabilitado. |

## 2. Ressalvas e Lacunas de Segurança (Para Auditoria Kimi / Pré-Produção)

1. **Ausência de autenticação e autorização (RBAC) — Risco Alto para produção**: nenhum endpoint exige login, JWT, API key ou papel de usuário. O header `X-Actor` é apenas informativo e pode ser forjado pelo cliente.
2. **Guarda `isKnightLeagueGameSource` depende de declaração do chamador — Risco Alto sem autenticação**: um cliente malicioso ou integração mal configurada que **omita** `X-Source-System` e campos `source`/`origin` ainda poderia chamar `POST /api/v1/matches/:id/result`. A solução definitiva requer **autenticação criptográfica por serviço** (chaves/tokens distintos para `official-admin` e `knight-league-game`).
3. **Ausência de CORS configurável**: não há middleware `cors` configurado. Requisições browser originadas de outro domínio (ex.: app hospedado no Lovable) serão bloqueadas pelo navegador até que uma allowlist explícita (`ALLOWED_ORIGINS`) seja aprovada e configurada.
4. **Validação parcial no nível de trigger**:
   - `secondary_position_id` em `roster_entries` é validada na camada Express (`server/modules/rosters.ts`), não por trigger SQLite.
   - `trg_match_competition_modality_insert` valida `INSERT`, mas não há trigger equivalente `BEFORE UPDATE` (embora nenhuma rota atual altere `modality_id`).
   - `modalities.active_rule_version_id` é validado na aplicação (sem FK no DDL para evitar dependência circular).
   - Em `trg_rule_versions_immutable_when_locked`, os campos `summary`, `status`, `effective_from` e `effective_to` permanecem editáveis para permitir transição `ACTIVE -> SUPERSEDED | ARCHIVED` sem alterar o payload.
5. **Ausência de rate limiting e headers HTTP de segurança (Helmet/CSP)** para exposição pública.
6. **Persistência em container**: o banco SQLite local (`./data/knight-league-core.db`) exige volume persistente em deploys cloud; sem volume, reinicializações recriam o banco a partir do seed inicial.
7. **Sem segredos no repositório**: `.env.example` contém apenas placeholders e `.gitignore` ignora `.env*`, `data/`, `*.db*` e `server.js`.
