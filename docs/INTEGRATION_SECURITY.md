# Segurança da Camada de Integração (Missão 02.8-B)

## 1. Travas Permanentes de Ativação

As seguintes proteções permanecem ativas e imutáveis (`Object.freeze`) em `src/core/integrationConfig.ts`:

```ts
baseUrl: null
integrationEnabled: false
readOperationsEnabled: false
writeOperationsEnabled: false
allowGameWritesToOfficialDomains: false
```

Além disso:
- `defaultCoreClient` é obrigatoriamente `DisabledCoreClient`.
- `createRealCoreClient` possui trava adicional `activationAuthorized: false` (default).
- Não há fallback automático de `DisabledCoreClient` ou `RealCoreClient` para `MockCoreClient`.

## 2. Alinhamento com Autenticação e RBAC (Missão 02.8-A)

- **Provedor padrão no frontend:** `UnconfiguredClientAuthAdapter` (`isConfigured() === false`, `getStatus() === 'PROVIDER_UNCONFIGURED'`, `getAccessToken() === null`).
- **Sessão em memória (`createInMemoryClientAuthAdapter`):** mantém token exclusivamente em variável de memória no closure JavaScript. Não utiliza `localStorage`, `sessionStorage`, cookies manuais ou credenciais fixas.
- **Autoridade no servidor:** a identidade no cliente (`ClientIdentity`) é apenas informativa para UX e defesa em profundidade; todas as decisões de autenticação, RBAC e isolamento continuam sob autoridade exclusiva do backend (`server/security/{auth,rbac,isolation}.ts`).
- **Sem IdP inventado:** nenhum emissor (`issuer`), `audience`, chave JWT, conta ou papel foi fabricado.
- **HTTPS obrigatório:** `RealCoreClient` recusa URLs `http:` ou inválidas mesmo se `activationAuthorized` for explicitamente definido como `true`.

## 3. Isolamento Campeonato Oficial ↔ Knight League Game

A proteção opera em camadas complementares:

### Camada Cliente (`src/core/`)
1. `hasGameSourceSignal` bloqueia `X-Source-System` / `X-Origin-System` contendo `KNIGHT_LEAGUE_GAME`, `GAME_ENGINE`, `GAME_SIMULATION`, `GAME_SANDBOX` ou `KL_GAME` em rotas oficiais (tanto em `DisabledCoreClient`, `MockCoreClient` quanto `RealCoreClient`).
2. `authAdapter.getIdentity()?.system === 'KNIGHT_LEAGUE_GAME'` é bloqueado em qualquer rota oficial (mesmo que o cabeçalho seja forjado para `OFFICIAL_MANUAL`).
3. `MockCoreClient` rotula cada resposta sintética com `dataSource: 'MOCK_TEST'`, é proibido em `environment: 'production'` e exige `allowMockMode: true`.
4. `assertOfficialDataSource` impede que qualquer estado com `dataSource: 'MOCK_TEST'` seja aceito em contexto oficial.

### Camada Servidor (preservada da Missão 02.8-A)
1. **Camada 1 não falsificável:** `req.auth.system === 'KNIGHT_LEAGUE_GAME'` é rejeitado com HTTP `403 GAME_SOURCE_FORBIDDEN` em qualquer rota oficial, mesmo se o token declarar papéis administrativos ou enviar `X-Source-System: OFFICIAL_MANUAL`.
2. **Camada 2 declarativa:** `isKnightLeagueGameSource` inspeciona cabeçalhos e payload (`source_system`, `data_source`, etc.) bloqueando escritas de origem Game com HTTP `403 GAME_RESULT_OVERWRITE_FORBIDDEN`.
3. **Permissões segregadas:** `game:sandbox:read` / `game:sandbox:write` não concedem acesso a `official:*`; `admin:system` cobre apenas `official:*`.

## 4. Proteção de Cabeçalhos, Erros e Telemetria

- `RealCoreClient` força `Authorization: Bearer <token>` a partir do `authAdapter` após mesclar `req.headers`, impedindo override por chamada.
- Query strings são removidas antes do registro de eventos (`sanitizePathForLog`).
- `sanitizeTechnicalMetadata` redige recursivamente chaves compatíveis com `token`, `secret`, `password`, `authorization`, `cookie`, `credential`, `api_key`, `document_code` e valores iniciados com `Bearer `.
- Erros `401`, `403`, `4xx`, `5xx`, rede e contrato (`CONTRACT_ERROR`) nunca são convertidos em `EMPTY` ou `SUCCESS`, evitando falso diagnóstico de "sem dados".

## 5. Verificação de Segredos e Armazenamento Local

- Nenhum arquivo `.env`, chave privada, token real ou URL oficial foi adicionado ao repositório.
- `src/core/` não utiliza `localStorage` nem `sessionStorage`.
- `src/league/`, `src/core/` e `src/App.tsx` não possuem strings literais `/api/v1` nem imports de `lib/api`.
- `src/league/` e `src/App.tsx` não possuem chamadas `fetch()`.
