# Knight League Core — Funcionalidades Ainda Não Implementadas

Esta lista registra de forma explícita o que **não faz parte da entrega atual**, garantindo alinhamento entre backend, frontend (Lovable) e auditoria (Kimi).

## Bloqueios Intencionais da Fase Atual
- **12 engines de simulação esportiva**: nenhuma engine foi implementada (`engine_status = 'NOT_IMPLEMENTED'` em todas as modalidades).
- **Definição oficial das 12 modalidades e nomes definitivos das 48 equipes**: cadastrados apenas como slots estruturais editáveis (`MOD-01`..`MOD-12`, `KL-01`..`KL-48`).
- **Fórmulas e cálculos automáticos de Ratings e Estatísticas**: apenas as tabelas de definição e registro estão prontas; nenhum cálculo ou valor fictício foi inserido.
- **Regulamentos finais de competições, elencos e Draft 2027**: mantidos como `PENDING` / `ORDER_PENDING`.

## Infraestrutura e Segurança Pendentes (Aguardando Autorização)
- **Autenticação e RBAC**: login/OAuth, JWT ou API keys por serviço (incluindo credenciais separadas para painel oficial e Knight League Game).
- **CORS com allowlist (`ALLOWED_ORIGINS`)**: necessário para chamadas diretas de browser a partir do Lovable em domínio externo.
- **Rate limiting e headers de segurança (`helmet`)**.
- **Runner incremental de migrações** (`v1 -> v2 -> ...`) além do DDL inicial `1.0.0`.
- **Sincronização do catálogo `GET /api/v1/docs`** para refletir todos os 65 endpoints (atualmente resume 34 rotas).
- **Backup automatizado / replicação do SQLite** ou migração futura para banco gerenciado (ex.: PostgreSQL), caso aprovado.

## Evoluções de Domínio e API
- **Paginação por cursor/offset** padronizada para listagens grandes (`audit-log`, `stat_records`, `rating_snapshots`, `matches`, `teams`).
- **Operações de exclusão lógica (soft delete) / arquivamento** em equipes, atletas, competições e partidas.
- **Atualização e remoção de fases, grupos e participantes de partidas** (atualmente apenas criação).
- **Transferência atômica de atleta entre elencos** em endpoint dedicado (`POST /rosters/transfer`).
- **Flag automática `status = 'TRADED'`** no endpoint `POST /api/v1/draft/:year/swap`.
- **Endpoint de importação em lote (CSV/JSON)** para nomeação das 48 equipes, presidentes e ordem confirmada do Draft 2027.
- **Cálculo automático de tabelas de classificação (standings)** por grupo/fase (depende do regulamento de cada modalidade).
- **Testes automatizados adicionais** cobrindo os demais endpoints ainda sem teste dedicado (atualmente 12 testes cobrem seed, idempotência, `PRAGMA foreign_key_check`, equipes, presidentes, elencos/reativação P2, Draft trade, competição/isolamento Game, regras travadas, `PATCH` estrito P3/P4 e FKs `404` P5) e testes E2E da interface React.
