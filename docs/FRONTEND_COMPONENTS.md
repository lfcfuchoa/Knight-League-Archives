# Documentação de Componentes — Knight League Frontend

## Camada Visual da Liga (`src/league/components/`)

### 1. `LeagueShell` (`LeagueShell.tsx`)
Layout estrutural principal em 2 colunas no desktop (`224px` + conteúdo fluido) e drawer em `<= 800px`.
- **Sidebar**: marca oficial (`knight-league-logo.png`), rótulo `O ECOSSISTEMA`, 13 links de navegação (`aria-current="page"` na rota ativa, marcador `2027` em `Draft`) e rodapé institucional.
- **Topbar**: botão hambúrguer acessível em mobile (`aria-expanded`, `aria-label`), breadcrumb `KNIGHT LEAGUE / CENTRAL DO CAMPEONATO` e atalho `DRAFT 2027 ↗`.
- **Main**: região `<main className="league-main" data-testid="league-ready">`.
- **Footer**: `KNIGHT LEAGUE` e `Identidade oficial · Dados sujeitos à documentação da liga`.

### 2. `CompetitionGrid` (`CompetitionVisuals.tsx`)
Renderiza os 3 cards clicáveis com identidade visual isolada por `[data-competition]`:
- `QUALIFIER` (`/competicoes/qualifier`)
- `MAJOR` (`/competicoes/major`)
- `THE CROWN` (`/competicoes/the-crown`)
Cada card exibe backdrop com scrim, wordmark horizontal oficial, troféu oficial, eyebrow numerado (`01 / COMPETIÇÃO`), título, descrição e ação `Explorar competição`. Possui fallback CSS limpo caso alguma imagem falhe ao carregar.

### 3. `CompetitionPanels` (`CompetitionVisuals.tsx`)
Props: `{ identity: CompetitionIdentity; section?: 'all' | 'scores' | 'table' }`.
- `scores`: painel `Placares` (`Dados pendentes`, `Partidas ainda não publicadas`).
- `table`: painel `Classificação` (`Dados pendentes`, tabela acessível com `caption.sr-only` e estado vazio `Aguardando classificação oficial. Nenhuma equipe foi inserida.`).
- `all`: inclui também `Chaves` (`Formato pendente`) e `Calendário` (`Datas pendentes`).

### 4. `CompetitionDetail` (`CompetitionVisuals.tsx`)
Página de detalhe de competição: link `← Todas as competições`, hero tematizado (`[data-competition]`) com backdrop, wordmark, `h1`, tagline, selo `Identidade oficial`, troféu oficial, cabeçalho `Acompanhe a competição` e os 4 painéis via `CompetitionPanels`.

### 5. `LeaguePage` & `DataStatePanel` (`LeaguePage.tsx`)
- `LeaguePage`: cabeçalho padronizado (`KNIGHT LEAGUE / CAMPEONATO`, `h1`, descrição) e área de conteúdo.
- `DataStatePanel<T>`: renderiza exclusivamente estados reais de consulta:
  - `awaiting-contract` (padrão enquanto `integrationEnabled = false`)
  - `loading` (`aria-busy="true"`, `role="status"`)
  - `empty`
  - `authentication`
  - `error` (`role="alert"` + botão `Tentar novamente` quando `onRetry` é fornecido)
  - `ready` (renderiza `children(state.data)`)

### 6. `ErrorBoundary` (`ErrorBoundary.tsx`)
Boundary React de classe capturando falhas inesperadas de renderização, exibindo fallback acessível em português com ações `Tentar novamente` e `Voltar ao início`.

## Camada de Integração Desativada (`src/core/`)
- `integrationConfig.ts`: configuração explícita bloqueando URL, leitura e escrita.
- `httpClient.ts`: cliente centralizado com tipagem de erro `CoreApiError` e guarda `CoreIntegrationDisabledError`.
- `dto.ts`: DTOs derivados estritamente de `docs/openapi.yaml` (Missão 02.6).
- `validators.ts`: validadores runtime com `zod` alinhados ao OpenAPI 3.0.3 (incluindo exceções `0|1`).
- `services.ts`: serviços organizados pelos domínios do Core (leitura preparada e bloqueada; escrita sempre bloqueada; isolamento do Knight League Game).
- `useCoreQuery.ts`: hook de estado e cache em memória (sem executar `fetch` enquanto desativado).
