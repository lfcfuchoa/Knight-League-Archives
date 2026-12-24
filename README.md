# Knight League Core

Backend oficial e console administrativo inicial do ecossistema **Knight League**. Armazena e disponibiliza os dados oficiais de modalidades, equipes, pessoas, atletas, elencos, presidentes, ordem do Draft de 2027, competições, partidas multi-formato, definições de ratings/estatísticas, versionamento de regras e trilha de auditoria imutável.

> **Escopo atual**: esta entrega consolida a infraestrutura de dados e API REST modular em `/api/v1`. As **12 engines de simulação ainda não foram implementadas** e nenhum regulamento pendente ou estatística fictícia foi fixado.

## Arquitetura Aprovada

- **Runtime**: Node.js `v22+` (testado em `v22.24.0`) com TypeScript em ESM (`"type": "module"`).
- **API**: Express `4.x` organizado por módulo em `server/modules/`, montado sob o prefixo `/api/v1`.
- **Validação**: Zod `^4` (ou versão instalada no `package.json`) em todas as entradas de escrita e enums compartilhados em `server/lib/validators.ts`.
- **Banco de dados**: SQLite nativo do Node.js (`node:sqlite` / `DatabaseSync`), modo `WAL`, `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, queries 100% parametrizadas e 6 triggers de integridade.
- **Console de apoio (Web)**: React 19 + Vite 8 + Tailwind CSS 4 em `src/` consumindo exclusivamente `/api/v1/*`.
- **Testes**: Node.js Test Runner nativo (`node:test` + `node:assert/strict`) com banco SQLite `:memory:` isolado e servidor HTTP em porta efêmera.

## Estrutura de Diretórios

```text
.
├── .env.example                    # Variáveis de ambiente (sem credenciais reais)
├── .gitignore
├── index.html
├── metadata.json
├── package.json
├── package-lock.json               # Lockfile oficial para instalação reprodutível (npm ci)
├── tsconfig.json
├── vite.config.ts
├── server.ts                       # Entrypoint (inicializa DB, seed, API e Vite/dist)
├── server/
│   ├── app.ts                      # Factory Express (createApp(db)) montando /api/v1/*
│   ├── db/
│   │   ├── connection.ts           # DatabaseSync, WAL, FK ON e helper withTransaction()
│   │   ├── schema.ts               # DDL completo (25 tabelas, índices e 6 triggers)
│   │   └── seed.ts                 # Seed idempotente (12 mod., 48 equipes, S2027, Draft 2027)
│   ├── lib/
│   │   ├── audit.ts                # Escrita imutável em entity_audit_log + parseJsonSafe
│   │   ├── errors.ts               # ApiError, asyncHandler e mapeamento de erros SQLite/Zod
│   │   ├── id.ts                   # createId(prefix), nowIso() e toSlug()
│   │   └── validators.ts           # Schemas/enums Zod, getActor e isKnightLeagueGameSource
│   └── modules/                    # 15 módulos REST (65 endpoints reais)
│       ├── health.ts
│       ├── docs.ts
│       ├── modalities.ts
│       ├── teams.ts
│       ├── people.ts
│       ├── athletes.ts
│       ├── rosters.ts
│       ├── presidents.ts
│       ├── draft.ts
│       ├── seasons.ts
│       ├── competitions.ts
│       ├── matches.ts
│       ├── game-isolation.ts
│       ├── ratings-stats.ts
│       └── rules.ts
├── src/                            # Console web administrativo (consome /api/v1/*)
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── components/                 # Modal, EmptyState, FeedbackBanner, ErDiagramSvg
│   ├── lib/                        # api.ts, types.ts, labels.ts
│   └── views/                      # 10 views cobrindo todos os módulos
├── tests/
│   └── core.test.ts                # 12 testes automatizados de integração, integridade e regressão (P2–P5)
└── docs/
    ├── DATA_MODEL.md               # Modelo de dados completo (25 tabelas e triggers)
    ├── API_DOCUMENTATION.md        # Documentação dos 65 endpoints reais
    ├── openapi.yaml                # Especificação OpenAPI 3.0.3
    ├── TEST_REPORT.md              # Relatório real de testes e limitações
    ├── SECURITY_INTEGRITY_REPORT.md# Auditoria de segurança e integridade
    └── UNIMPLEMENTED_FEATURES.md   # Lista do que ainda não foi implementado
```

## Requisitos

- Node.js `>= 22.x` (necessário para `node:sqlite` / `DatabaseSync` e type-stripping nativo no script `start`).
- `npm` (`package-lock.json` versionado com `esbuild@^0.28.0` compatível com `vite@8.x` e `tsx@4.21.0`).

## Instalação

Instalação limpa e reprodutível (recomendada):

```bash
npm ci
```

Para atualização de dependências em desenvolvimento, use `npm install`. Não é necessário `--legacy-peer-deps`.

Copie o arquivo de variáveis de ambiente se desejar customizar o caminho do banco:

```bash
cp .env.example .env
```

### Variáveis de ambiente (`.env.example`)

| Variável | Obrigatória | Padrão | Descrição |
| --- | --- | --- | --- |
| `DATABASE_PATH` | Não | `./data/knight-league-core.db` | Caminho do arquivo SQLite local. Use `:memory:` apenas em testes. |
| `PORT` | Não | `3000` | Porta HTTP do servidor Express. |
| `NODE_ENV` | Não | `development` | Em `production`, serve arquivos estáticos de `dist/` em vez do middleware Vite. |
| `GEMINI_API_KEY` | Não | — | Placeholder padrão do ambiente AI Studio. **Não utilizada** pelo backend atual do Knight League Core. |
| `APP_URL` | Não | — | URL pública onde o app está hospedado (injetada pelo ambiente). |

## Execução

| Comando | Ação |
| --- | --- |
| `npm run dev` | Inicia Express + Vite middleware em `http://0.0.0.0:3000` (executa schema e seed idempotente automaticamente no boot). |
| `npm run build` | Gera o frontend em `dist/` e o bundle do servidor em `server.js` via `esbuild`. |
| `npm start` | Executa `node --no-warnings server.ts` (requer Node 22+; em produção defina `NODE_ENV=production`). |
| `npm test` | Executa os 12 testes automatizados de integração e regressão em `tests/core.test.ts` usando banco SQLite em memória. |
| `npm run lint` | Executa verificação de tipos TypeScript (`tsc --noEmit`). |
| `npm run clean` | Remove `dist/` e `server.js`. |

## Banco de Dados, Migrações e Seed Inicial

Na inicialização (`server.ts`), o sistema executa automaticamente:
1. `openDatabase()` — abre o arquivo SQLite em `DATABASE_PATH`, ativa `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON` e `PRAGMA busy_timeout = 5000`.
2. `initializeSchema(db)` — aplica o DDL idempotente (`CREATE TABLE IF NOT EXISTS`, índices e triggers) e registra a versão `1.0.0` em `schema_migrations`.
3. `seedInitialData(db)` — popula de forma idempotente (apenas quando vazio):
   - **1 temporada**: `S2027` (`Temporada 2027`, status `PLANNED`).
   - **1 versão base de regras**: `CORE-RULES-0.1.0` (`0.1.0-pending`, status `PENDING`, `is_locked = 0`).
   - **12 modalidades**: `MOD-01` .. `MOD-12` (`match_format_type = 'CUSTOM_PENDING'`, `regulation_status = 'PENDING'`, `engine_status = 'NOT_IMPLEMENTED'`, `is_provisional = 1`).
   - **48 equipes oficiais**: `KL-01` .. `KL-48` (`is_official = 1`, `is_provisional = 1`, `status = 'PENDING_SETUP'`, `official_order = 1..48`).
   - **1 evento Draft 2027**: `DRAFT-2027` (`status = 'ORDER_PENDING'`, `rounds_count = NULL`) com **48 picks da Rodada 1** (`overall_pick` 1..48, `status = 'OPEN'`, `selected_athlete_id = NULL`).
   - **Zero estatísticas, zero ratings e zero partidas fictícias.**

> **Nota sobre migrações**: atualmente existe apenas a versão inicial `1.0.0` controlada em `schema_migrations`. Um runner incremental de migrações (`v1 -> v2 -> ...`) está listado em `docs/UNIMPLEMENTED_FEATURES.md`.

## Integração com Frontend no Lovable

Para conectar o frontend desenvolvido no Lovable sem criar um banco paralelo:

1. **Contrato oficial**: utilize `docs/openapi.yaml` e `docs/API_DOCUMENTATION.md` como fonte única de tipos e rotas (`/api/v1/*`). Os tipos TypeScript espelhados do console estão em `src/lib/types.ts`.
2. **Envelope de resposta**:
   - Listagens: `{ "data": [...], "total": number }`
   - Item único / mutações: `{ "data": { ... } }`
   - Erros: `{ "error": { "code": "CODIGO", "message": "Mensagem", "details"?: ... } }`
3. **Header opcional de auditoria**: envie `X-Actor: <identificador>` nas requisições de escrita para rastreabilidade em `entity_audit_log`.
4. **Atenção sobre CORS e Autenticação (pré-requisito de produção)**: a versão atual **não** possui middleware CORS nem autenticação configurada. Antes de o Lovable (hospedado em outro domínio) chamar esta API diretamente no navegador, é necessário autorizar a inclusão de **CORS restrito por allowlist** e **autenticação/RBAC** (ou consumir via proxy server-side). Veja detalhes em `docs/SECURITY_INTEGRITY_REPORT.md`.

## Documentação Complementar

- [Modelo de Dados (`docs/DATA_MODEL.md`)](docs/DATA_MODEL.md)
- [Documentação da API — 65 endpoints (`docs/API_DOCUMENTATION.md`)](docs/API_DOCUMENTATION.md)
- [Especificação OpenAPI 3.0.3 (`docs/openapi.yaml`)](docs/openapi.yaml)
- [Relatório de Testes (`docs/TEST_REPORT.md`)](docs/TEST_REPORT.md)
- [Relatório de Segurança e Integridade (`docs/SECURITY_INTEGRITY_REPORT.md`)](docs/SECURITY_INTEGRITY_REPORT.md)
- [Funcionalidades Ainda Não Implementadas (`docs/UNIMPLEMENTED_FEATURES.md`)](docs/UNIMPLEMENTED_FEATURES.md)
