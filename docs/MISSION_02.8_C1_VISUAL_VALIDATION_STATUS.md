# Status de Validação Visual e Funcional — Missão 02.8-C.1

> **Conclusão objetiva:** **NÃO FOI POSSÍVEL** executar inspeção visual real em navegador neste ambiente. Conforme regra desta missão, renderização SSR (`renderToStaticMarkup`) e testes de código **não** são apresentados como equivalentes a uma validação visual real.

---

## 1. Verificação de Disponibilidade de Navegador no Container

| Ferramenta / Pacote verificado | Resultado |
|---|---|
| Binário `chromium` | `MISSING` |
| Binário `chromium-browser` | `MISSING` |
| Binário `google-chrome` | `MISSING` |
| Binário `firefox` | `MISSING` |
| Binário `playwright` | `MISSING` |
| Binário `puppeteer` | `MISSING` |
| Pacote Node `playwright` | `MISSING` |
| Pacote Node `puppeteer` | `MISSING` |
| Pacote Node `puppeteer-core` | `MISSING` |
| Pacote Node `@playwright/test` | `MISSING` |

## 2. Itens Verificados Apenas por Código / SSR (NÃO Visual)

- **Rotas:** `tests/frontend.test.ts` confirma `16` rotas estáticas + `2` dinâmicas (`/equipes/:id`, `/atletas/:id`) = **18 rotas oficiais** + fallback `not-found` (404).
- **Navegação:** `13` seções em `LEAGUE_NAV_ITEMS` e `3` identidades competitivas (`qualifier`, `major`, `the-crown`).
- **Assets:** `public/favicon.png` e `10` PNGs em `public/assets/knight-league/` presentes e não vazios em disco.
- **Fontes:** `index.html:14–16` referencia `Plus Jakarta Sans` e `IBM Plex Mono` via Google Fonts (`https://fonts.googleapis.com`). **Observação:** o carregamento real depende de rede externa e de permissão em futura política `Content-Security-Policy` (sem navegador real, não foi confirmado se as fontes renderizaram sem fallback).
- **Estados de comunicação via SSR (`renderToStaticMarkup`):** os 11 estados de `DataStatePanel` renderizam sem erro; porém foi detectado um problema real de UX em `UNAVAILABLE`/`429` (ver `MISSION_02.8_C1_CONTRACT_GAP_ANALYSIS.md`, §3).

## 3. Itens Pendentes de Inspeção Visual Real (Desktop, Tablet, Mobile)

Todos permanecem **PENDENTE DE VALIDAÇÃO EXTERNA** até execução em navegador real:

- Comparação visual com a referência oficial publicada (`knight-league-thirteen-paths.lovable.app`) em desktop, tablet e mobile.
- Sidebar, cabeçalho, rodapé e abertura/fechamento do menu mobile.
- Renderização efetiva das 18 rotas oficiais, páginas de detalhes (`/equipes/:id`, `/atletas/:id`) e página 404 (incluindo comportamento HTTP 200 SPA vs HTTP 404).
- Confirmação de aplicação real das fontes `Plus Jakarta Sans` e `IBM Plex Mono` (pesos 400–700).
- Nitidez, proporção e carregamento dos 11 assets de imagem em diferentes densidades de tela.
- Visualização real dos estados `LOADING` (skeleton), `EMPTY`, `UNAVAILABLE`, `RATE_LIMITED` (após correção), `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `SERVER_ERROR`, `NETWORK_ERROR` e `CONTRACT_ERROR`.
