# Inventário do Frontend — Knight League

Referência visual e estrutural oficial examinada diretamente em **2026-12-24**:
- URL publicada: `https://knight-league-thirteen-paths.lovable.app/`
- Assets oficiais recuperados localmente em `public/assets/knight-league/` (10 PNGs + `public/favicon.png`)
- Chunks examinados: `index.html`, `styles-Bv7mEz1p.css`, `index-wFgcq7O5.js`, `routes-uKRj5i_a.js`, `competition-visuals-BfpUFCSF.js`, `league-page-BbZsX8L0.js` e todos os chunks de rota (`atletas`, `calendarios`, `competicoes`, `draft`, `elencos`, `equipes`, `estatisticas`, `historico`, `modalidades`, `rankings`, `ratings`, `resultados`, `competicoes_.qualifier`, `competicoes_.major`, `competicoes_.the-crown`, `atletas_._id`, `equipes_._id`).

## Classificação de Estado

| Legenda | Significado |
| --- | --- |
| **Verificada** | Identificada diretamente no site publicado (HTML/CSS/JS) |
| **Reconstruída** | Reproduzida no código local em `src/league/` com fidelidade visual/estrutural |
| **Preparada** | Infraestrutura criada em `src/core/` com integração desativada |
| **Pendente** | Depende de documentação oficial, auth/RBAC ou ativação da integração na Missão 02.8+ |

## 1. Páginas Encontradas (18 rotas / 13 seções principais)

| Rota | Página | Origem | Estado nesta missão |
| --- | --- | --- | --- |
| `/` | Dashboard | Verificada | Reconstruída (fiel à referência) |
| `/competicoes` | Competições | Verificada | Reconstruída (3 cards oficiais + aviso) |
| `/competicoes/qualifier` | QUALIFIER | Verificada | Reconstruída (hero + 4 painéis vazios oficiais) |
| `/competicoes/major` | MAJOR | Verificada | Reconstruída (hero + 4 painéis vazios oficiais) |
| `/competicoes/the-crown` | THE CROWN | Verificada | Reconstruída (hero + 4 painéis vazios oficiais) |
| `/modalidades` | Modalidades | Verificada | Reconstruída + Preparada (`coreServices.modalities`) |
| `/equipes` | Equipes | Verificada | Reconstruída + Preparada (`coreServices.teams`) |
| `/equipes/:id` | Detalhe de Equipe | Verificada | Reconstruída + Preparada (`coreServices.teams.get`) |
| `/atletas` | Atletas | Verificada | Reconstruída + Preparada (`coreServices.athletes`) |
| `/atletas/:id` | Detalhe de Atleta | Verificada | Reconstruída + Preparada (`coreServices.athletes.get`) |
| `/elencos` | Elencos | Verificada | Reconstruída + Preparada (`coreServices.rosters`) |
| `/draft` | Draft 2027 | Verificada | Reconstruída + Preparada (`coreServices.draft`) |
| `/calendarios` | Calendários | Verificada | Reconstruída + Preparada (depende de datas oficiais) |
| `/resultados` | Resultados | Verificada | Reconstruída (3 grupos de placar: `QUALIFIER`, `MAJOR`, `THE CROWN`) |
| `/rankings` | Rankings | Verificada | Reconstruída (3 grupos de classificação separados) |
| `/ratings` | Ratings | Verificada | Reconstruída + Preparada (`coreServices.ratingsStats`) |
| `/estatisticas` | Estatísticas | Verificada | Reconstruída + Preparada (`coreServices.ratingsStats`) |
| `/historico` | Histórico | Verificada | Reconstruída + Preparada (`coreServices.seasons` / `rules`) |

## 2. Navegação e Shell
- Sidebar fixa à esquerda (`224px` desktop, colapsa em `200px` até `1100px`, drawer móvel `240px` em `<= 800px`).
- Marca oficial com `knight-league-logo.png` (`419×501`), título `KNIGHT / LEAGUE` e subtítulo `MULTIESPORTIVA`.
- Rótulo de seção: `O ECOSSISTEMA`.
- 13 links primários (`Draft` exibe marcador `2027`).
- Rodapé da sidebar: `UMA LIGA. MÚLTIPLAS CONQUISTAS.` / `O esporte nos une. A competição nos eleva.`
- Topbar (`79px` desktop, `70px` mobile): botão menu (mobile), breadcrumb `KNIGHT LEAGUE / CENTRAL DO CAMPEONATO`, atalho `DRAFT 2027 ↗`.
- Rodapé principal: `KNIGHT LEAGUE` / `Identidade oficial · Dados sujeitos à documentação da liga`.

## 3. Componentes Reutilizáveis Identificados
- `LeagueShell` (sidebar, topbar, drawer mobile, main, footer)
- `CompetitionGrid` (3 cards: `QUALIFIER`, `MAJOR`, `THE CROWN`)
- `CompetitionPanels` (4 painéis: `Placares`, `Classificação`, `Chaves`, `Calendário`, suportando `section: 'all' | 'scores' | 'table'`)
- `CompetitionDetail` (botão voltar, hero com fundo/wordmark/troféu, cabeçalho e 4 painéis)
- `LeaguePage` (eyebrow `KNIGHT LEAGUE / CAMPEONATO`, `h1`, descrição e conteúdo/estado)
- `DataStatePanel` (estados `awaiting-contract`, `loading`, `empty`, `authentication`, `error`, `ready`)
- `ErrorBoundary` e página `404`

## 4. Estados de Interface
- **Carregamento (`loading`)**: mensagem acessível `role="status"` + `aria-busy="true"` + skeleton visual discreto (`Consultando dados oficiais do Core…`).
- **Aguardando contrato (`awaiting-contract`)**: estado padrão enquanto a integração permanece desativada (`Aguardando documentação oficial` — nenhum dado fictício exibido).
- **Vazio (`empty`)**: `O Core não retornou registros para esta consulta.`
- **Autenticação (`authentication`)**: `A sessão ou a permissão de acesso ao Core precisa ser validada.`
- **Erro (`error`)**: `role="alert"` + botão `Tentar novamente` com handler funcional.

## 5. Formulários e Interações
- **Navegação SPA completa** entre as 18 rotas via History API (`pushState` / `popstate`), incluindo atualização de `<title>` e `<meta name="description">`.
- **Drawer móvel** com `aria-expanded`, fechamento ao clicar em link ou no backdrop.
- **Botão de nova tentativa (`Tentar novamente`)** nos estados de erro.
- **Simulador de estados da UI**? *Não* adicionado como telemetria falsa — os estados são exercitados de forma real pelo componente `DataStatePanel` e validados por testes automatizados.
- **Formulários de escrita (POST/PATCH/DELETE)**: **não existem** na versão publicada do Lovable e **não foram habilitados** nesta missão (`writeOperationsEnabled = false`).

## 6. Responsividade Identificada (breakpoints exatos do CSS publicado)
- `>= 1500px`: cards de competição com `min-height: 475px`, troféu `135×240px`.
- `<= 1100px`: sidebar `200px`, padding reduzido, `institutional-tag` e `draft-emblem` ocultados.
- `<= 800px`: sidebar em drawer fixo abaixo da topbar (`70px`), botão `menu-toggle` visível.
- `<= 580px`: grid de estatísticas, competições, painéis, `draft-feature`, `documentation-note` e `league-footer` em coluna única; subtítulo da topbar ocultado.
- `prefers-reduced-motion: reduce`: transições e `transform` em hover desativados.

## 7. Dependências de Backend e Limitações Não Confirmadas
- **O site publicado não possui formulários, filtros ativos, paginação ou dados oficiais populados**: todas as páginas internas estão intencionalmente em estado `awaiting-contract`.
- **Identidades competitivas (`QUALIFIER`, `MAJOR`, `THE CROWN`)**: existem visualmente no frontend publicado, mas **ainda não existem** como colunas/categorias oficiais no banco/OpenAPI do Core (`C12` pendente).
- **Cores e logos das 48 equipes**: não existem no Core (`C15` pendente) nem no site publicado.
- **Critérios de classificação, desempate e chaveamentos**: ausentes tanto no site publicado quanto no Core (`C13` pendente).
- **Política de privacidade/PII e autenticação/RBAC**: pendentes (`C14`, `C16`).
- **Nenhum dado de demonstração foi usado para preencher rankings, resultados, ratings ou estatísticas oficiais.**
