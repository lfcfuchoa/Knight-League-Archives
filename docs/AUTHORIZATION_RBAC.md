# Autorização e RBAC — Knight League Core (Missão 02.8-A)

## 1. Princípio: Negar por Padrão

- Toda rota protegida em `/api/v1/*` exige permissão explícita verificada **no servidor** (`server/security/rbac.ts`).
- `roleBindings` inicia **vazio** (`{}`) até que a governança da Knight League ratifique as funções oficiais.
- Funções desconhecidas ou ausentes resolvem para **zero permissões** (`403 FORBIDDEN_INSUFFICIENT_PERMISSION`).
- Permissões enviadas em cabeçalhos ou corpo pelo frontend são ignoradas.
- Toda tentativa negada (`401` / `403`) é registrada em `entity_audit_log` sem tokens, senhas ou dados sensíveis.

## 2. Vocabulário Técnico de Permissões

> **Nota**: este conjunto representa os domínios técnicos reais da API; o catálogo oficial de cargos/funções da liga permanece **pendente de definição**.

| Permissão | Escopo |
| --- | --- |
| `official:read` | Leitura de domínios oficiais (modalidades, equipes, atletas, elencos, presidentes, Draft, temporadas, competições, partidas, ratings/stats, regras, `/docs` e `/health` completo). |
| `official:write` | Escrita cadastral oficial (exceto resultados/estatísticas oficiais, PII e regras). |
| `official:results:write` | Operações sensíveis: `POST /matches/:id/result`, `PATCH /matches/:id/status`, `POST /ratings-stats/ratings/snapshots`, `POST /ratings-stats/stats/records`. |
| `official:people:pii:read` | Leitura restrita de `/people` e `/people/:id` (alinhado ao item **C14**). |
| `official:people:pii:write` | Escrita restrita de `/people` e `/people/:id` (alinhado ao item **C14**). |
| `official:rules:manage` | Criação, atualização e travamento de versões de regras (`/rules`). |
| `official:audit:read` | Leitura do log imutável de auditoria (`/rules/audit-log`). |
| `game:sandbox:read` | Leitura do canal isolado (`/game-isolation/records`). |
| `game:sandbox:write` | Ingestão no canal isolado (`POST /game-isolation/records`). |
| `admin:system` | Permissões administrativas **exclusivamente oficiais** (`official:*`). **Não** concede acesso ao canal Game nem permite que `KNIGHT_LEAGUE_GAME` altere dados oficiais. |

## 3. Regra para Rotas Desconhecidas

Qualquer rota não mapeada explicitamente recai em `admin:system`, preservando o comportamento negar por padrão.

## 4. Pendências Externas

- Ratificar o catálogo oficial de cargos (ex.: direção, arbitragem, comissão de modalidades, presidente de equipe, imprensa, público).
- Definir política de acesso por escopo de recurso (ex.: presidente acessa apenas a própria equipe) e política LGPD para `document_code`, `birth_date` e `full_name` (**C14**).
