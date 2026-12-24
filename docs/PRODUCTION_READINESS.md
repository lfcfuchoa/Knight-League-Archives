# Avaliação de Prontidão para Produção — Knight League Core (Missão 02.8-A)

## Veredito Atual

**NÃO PRONTO PARA PRODUÇÃO PÚBLICA** — o backend está **estruturalmente preparado** com controles reais de segurança em código, porém **não deve ser exposto externamente** até que as dependências externas abaixo sejam resolvidas e homologadas.

## 1. Controles Implementados Nesta Missão

- [x] Arquitetura de autenticação desacoplada e padrão negar por padrão (`UnconfiguredAuthProvider`).
- [x] Verificador JWT HS256 compatível com `node:crypto` (`timingSafeEqual`, bloqueio de `alg: none`, `exp`/`nbf`/`iss`/`aud`/`sub`).
- [x] RBAC negar por padrão com separação de leitura/escrita, resultados oficiais, PII (`/people`), regras, auditoria e canal isolado do Game.
- [x] Isolamento em duas camadas (identidade verificada no servidor + sinais declarativos + constraints SQLite).
- [x] CORS por allowlist explícita (wildcard `*` bloqueado).
- [x] Cabeçalhos de segurança, `CSP` estrito na API, `Cache-Control: no-store`, método guard (`405`), limite JSON (`256kb`, `413`), rate limiting (`429`) e erros sanitizados.
- [x] Auditoria imutável com redação recursiva de dados sensíveis (`sanitizeForAudit`).
- [x] Migração aditiva `1.0.1-security-triggers` (`trg_match_competition_modality_update`) e permissão `0o600` no arquivo SQLite.
- [x] Integração do frontend mantida **estritamente desativada** (`baseUrl: null`, `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`).

## 2. Bloqueadores Externos Pendentes Antes de Produção

1. **Provedor oficial de identidade (IdP)** — escolha, provisionamento, emissão de tokens com escopos segregados (`OFFICIAL_PORTAL`, `OFFICIAL_ADMIN`, `KNIGHT_LEAGUE_GAME`) e rotação de chaves (preferencialmente RS256/ES256 via JWKS).
2. **Catálogo oficial de funções e permissões (RBAC)** — preenchimento de `roleBindings` e política LGPD para dados pessoais (**C14**).
3. **Domínio oficial e TLS/HTTPS** — certificado válido, terminação TLS, `TRUST_PROXY`, `ENABLE_HSTS=true`, `FORCE_HTTPS_REDIRECT=true`.
4. **Origem definitiva do frontend (`ALLOWED_ORIGINS`)** — confirmação do domínio de produção antes de liberar CORS.
5. **Infraestrutura de produção** — volume persistente e backup criptografado para SQLite (ou migração planejada para banco gerenciado), rate limiting distribuído/WAF, monitoramento e alertas de segurança.
6. **Testes em navegador real** — pendente da Missão 02.7.1 para homologação visual pixel a pixel.
7. **Integração controlada (Missão 02.8-B)** — aguarda autorização expressa após avaliação desta entrega.
