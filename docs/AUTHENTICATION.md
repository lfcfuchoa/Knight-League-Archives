# Arquitetura de Autenticação — Knight League Core (Missão 02.8-A)

## 1. Estado Atual

Nenhum provedor oficial de identidade (IdP), credencial, usuário ou senha foi inventado ou ativado nesta missão.

- **Provedor padrão em execução**: `UnconfiguredAuthProvider` (`server/security/auth.ts`).
- **Comportamento sem token**: todas as rotas protegidas (`/api/v1/*`, exceto `/health` mínimo) retornam `401 TOKEN_MISSING`.
- **Comportamento com token arbitrário enquanto não há IdP configurado**: retorna `503 AUTH_PROVIDER_NOT_CONFIGURED`.
- **Identidade de auditoria (`getActor`)**: lê exclusivamente `req.auth.displayActor` / `req.auth.subject`; o cabeçalho `X-Actor` **não** é mais confiado como identidade.

## 2. Interface Desacoplada (`AuthProvider`)

Qualquer provedor oficial futuro (OIDC/JWKS, Firebase Auth, OAuth2/Introspection ou IdP corporativo) deverá implementar:

```ts
export interface AuthProvider {
  readonly name: string;
  isConfigured(): boolean;
  verifyRequest(req: Request): AuthenticatedPrincipal | Promise<AuthenticatedPrincipal>;
}
```

### Verificador JWT HS256 Preparado (`JwtHs256AuthProvider`)

Implementado com `node:crypto` (sem dependências externas):

- Aceita exclusivamente `Authorization: Bearer <token>`.
- Bloqueia `alg: none` e qualquer algoritmo diferente de `HS256`.
- Compara assinaturas em tempo constante (`crypto.timingSafeEqual`).
- Valida `exp` (obrigatório), `nbf` (quando presente), `iss` (`AUTH_ISSUER`), `aud` (`AUTH_AUDIENCE`), `sub` (não vazio, máx. 120 chars) e `system`.
- Exige chave mínima de **32 bytes**.
- Não armazena senhas em texto puro nem registra tokens em logs ou auditoria.

## 3. Requisitos Pendentes para Conectar um Provedor Oficial

1. Definir o provedor de identidade oficial (ex.: OIDC/JWKS com RS256/ES256, Firebase Auth ou IdP gerenciado).
2. Definir `AUTH_ISSUER`, `AUTH_AUDIENCE` e gestão de chaves/rotação (`Secrets` / KMS — nunca no repositório).
3. Emitir identidades distintas e segregadas para:
   - `OFFICIAL_PORTAL` (frontend público/autenticado)
   - `OFFICIAL_ADMIN` (operação oficial da liga)
   - `KNIGHT_LEAGUE_GAME` (exclusivamente canal isolado `/game-isolation/*`)
4. Definir política de expiração, revogação e renovação de tokens (e cookies `HttpOnly; Secure; SameSite=None; Partitioned` apenas se cookies forem adotados).
