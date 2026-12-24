# Preparação da Integração com o Knight League Core

## 1. Estado Atual (Bloqueio Explícito — Missão 02.7)

A configuração central em `src/core/integrationConfig.ts` mantém **todas** as operações reais desativadas:

```ts
export const CORE_INTEGRATION_CONFIG = Object.freeze({
  baseUrl: null as string | null,
  integrationEnabled: false,
  readOperationsEnabled: false,
  writeOperationsEnabled: false,
  timeoutMs: 10000,
  allowGameWritesToOfficialDomains: false,
});
```

### Garantias Implementadas
- **Zero chamadas HTTP reais**: `coreHttpClient` aborta antes de invocar `fetch` se `integrationEnabled === false`, `baseUrl === null` ou `readOperationsEnabled === false`, lançando `CoreIntegrationDisabledError`.
- **Zero operações de escrita**: qualquer tentativa de `POST`/`PATCH`/`DELETE` é bloqueada enquanto `writeOperationsEnabled === false`.
- **Separação Campeonato vs. Knight League Game**: `coreHttpClient` recusa headers/origens de jogo (`KNIGHT_LEAGUE_GAME`, `GAME_ENGINE`, `GAME_SIMULATION`, `GAME_SANDBOX`, `KL_GAME`) em domínios oficiais.
- **Zero dados fictícios**: enquanto desativada, `useCoreQuery` retorna imediatamente `{ status: 'awaiting-contract' }`, sem inventar equipes, atletas, placares, classificações ou estatísticas.

## 2. Alinhamento com os Contratos da Missão 02.6 (`docs/openapi.yaml`)
- DTOs (`src/core/dto.ts`) cobrem as entidades documentadas sem inventar campos, enums ou colunas inexistentes.
- Validadores runtime (`src/core/validators.ts`) utilizam `zod` (já presente em `package.json`) e refletem o comportamento real:
  - Envelopes heterogêneos (`{ data, total }`, `{ data }`, raiz `health`/`docs`, `{ deleted: true }`, `{ policy, data, blockedAttempts }`, `{ error }`).
  - As 3 exceções reais `0 | 1` (`C07`): `GET /people/:id` (`athlete_profile.draft_eligible`, `presidencies[].is_current`) e `GET /athletes/:id` (`roster_history[].is_active`).
  - Dupla serialização `*_json` + objeto parseado (`C08`), incluindo `blockedAttempts[]` sem `before` parseado.
  - Diferença `person_code` em `GET /teams/:id` (omitido) vs. `GET /teams/:id/presidents` e `GET /presidents` (presente).

## 3. Divergências Registradas (Frontend Publicado vs. Core)
| Tema | Frontend publicado | Contrato Core (`docs/openapi.yaml`) | Ação na Missão 02.7 |
| --- | --- | --- | --- |
| `QUALIFIER` / `MAJOR` / `THE CROWN` (`C12`) | 3 identidades distintas com rotas, troféus e painéis separados | `competitions` não possui coluna/enum vinculando a essas 3 identidades | Mantidas visualmente separadas; não inventado mapeamento no DTO |
| Classificações e chaves (`C13`) | Painéis vazios por competição | `standings_rule_json` é JSON livre, sem endpoints de tabela/chaveamento | Mantidos vazios até definição oficial |
| `MATCH_PARTICIPANT` (`C11`) | Não exibido | Aceito em `stat_metric_definitions.entity_scope`, rejeitado em `stat_records.entity_type` | Documentado no tipo/validador sem mascarar a divergência |
| Dados pessoais / PII (`C14`) | Nenhum dado exibido | `/people` retorna `document_code` e `birth_date` sem auth/RBAC | Não expostos em UI; marcados como restritos |
| Cores e logos das 48 equipes (`C15`) | Não exibidos | Inexistentes no schema `teams` | Não inventados |

## 4. Checklist Pré-Ativação (Missão 02.8+)
Antes de alterar `integrationEnabled` ou `readOperationsEnabled` para `true`:
1. Definir URL HTTPS oficial de produção (`baseUrl`).
2. Implantar autenticação e RBAC (nunca expor `document_code` sem autorização — `C14`).
3. Configurar allowlist CORS no Core, rate limiting e headers de segurança (`C16`).
4. Resolver divergências `C07` (flags `0|1`), `C08` (`blockedAttempts[].before`), `C11` (`MATCH_PARTICIPANT`) e `C12`/`C13` (`QUALIFIER`/`MAJOR`/`THE CROWN` + classificações).
5. Validar `npm test` + `tests/contract.test.ts` + `tests/frontend.test.ts` com o ambiente alvo.
