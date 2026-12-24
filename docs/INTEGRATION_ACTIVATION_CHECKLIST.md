# Checklist de Ativação da Integração Real — Knight League (Missão 02.8-B)

> **Importante:** Nenhuma etapa deste checklist deve ser marcada como concluída nem utilizada para habilitar tráfego real antes da entrega formal das dependências externas e autorização explícita da gestão do projeto.

## 1. Infraestrutura e Rede
- [ ] Domínio HTTPS oficial provisionado para o Knight League Core (certificado TLS válido).
- [ ] URL oficial definida para `baseUrl` (com protocolo `https:`).
- [ ] Lista explícita de origens do frontend configurada em `ALLOWED_ORIGINS` (sem wildcard `*`).
- [ ] Configuração de proxy reverso validada (`trustProxy` + `forceHttpsRedirect` + `enableHsts` apenas sob HTTPS real).
- [ ] Rate limiting calibrado para tráfego real de leitura institucional.

## 2. Identidade, Autenticação e RBAC
- [ ] Provedor oficial de identidade (IdP) escolhido e contratado.
- [ ] `issuer`, `audience`, algoritmo assimétrico/chaves e expiração definidos fora do código-fonte.
- [ ] Estratégia de renovação de sessão segura (somente em memória ou cookie `HttpOnly`/`Secure`/`SameSite`) aprovada.
- [ ] `ClientAuthAdapter` real implementado substituindo `UnconfiguredClientAuthAdapter`.
- [ ] Mapeamento oficial de papéis (`roleBindings`) aprovado para:
  - [ ] Leitura pública/institucional (`official:read`)
  - [ ] Acesso a PII (`official:people:pii:read` / `write` — C14)
  - [ ] Escrita operacional (`official:write`, `official:results:write`, `official:rules:manage`)
  - [ ] Auditoria (`official:audit:read`)
  - [ ] Sandbox isolado do Knight League Game (`game:sandbox:read` / `write`)

## 3. Fechamento dos Contratos Pendentes
- [ ] **C07:** Decidir normalização booleana de `athlete_profile.draft_eligible`, `presidencies[].is_current` e `roster_history[].is_active` (ou manter contrato `0|1` documentado).
- [ ] **C08:** Harmonizar campos `*_json` duplicados e incluir/dispensar `blockedAttempts[].before`.
- [ ] **C09:** Política oficial de timezone em campos de data/hora (`scheduled_at`, etc.).
- [ ] **C11:** Resolver divergência `MATCH_PARTICIPANT` entre `stat_metric_definitions` e `stat_records`.
- [ ] **C12:** Definir vínculo oficial entre `QUALIFIER`, `MAJOR`, `THE CROWN` e `competitions`.
- [ ] **C13:** Publicar contrato oficial de Rankings/standings, pontuação e desempate.
- [ ] **C14:** Aprovar política de privacidade e mascaramento de `document_code`, `birth_date` e `full_name`.
- [ ] **C15:** Entregar cores e logotipos oficiais das 48 equipes.
- [ ] **C16:** Fechar divergências residuais de validação (F2–F10).
- [ ] Harmonizar formalmente o delta de `GET /health` (mínimo público 02.8-A vs completo 02.6).
- [ ] Definir contrato para eventos não-partida em `/calendarios`.

## 4. Garantia de Qualidade e Visual
- [ ] Verificação visual real em navegador headless/desktop/mobile comparada à versão oficial de referência (pendência residual da Missão 02.7.1).
- [ ] Confirmar fontes (`Plus Jakarta Sans` / `IBM Plex Mono`) e comportamento HTTP 404/SPA em produção.
- [ ] Executar bateria de testes E2E em ambiente de homologação (leitura apenas inicialmente, `writeOperationsEnabled: false`).
- [ ] Validar que `KNIGHT_LEAGUE_GAME` continua bloqueado em todas as rotas oficiais em homologação.

## 5. Autorização de Virada (Rollout Controlado)
- [ ] Autorização formal registrada para alterar `CORE_INTEGRATION_CONFIG` (`integrationEnabled: true`, `readOperationsEnabled: true`, `baseUrl: "https://..."`).
- [ ] Autorização formal registrada para `activationAuthorized: true` em `RealCoreClient`.
- [ ] Manter `writeOperationsEnabled: false` e `allowGameWritesToOfficialDomains: false` durante a fase inicial de leitura.
- [ ] Plano de rollback validado (reversão imediata para `DisabledCoreClient` / tag `knight-league-missao-02.8-b`).
