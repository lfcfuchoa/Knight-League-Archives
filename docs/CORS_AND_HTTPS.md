# CORS, Cabeçalhos HTTP e HTTPS — Knight League Core (Missão 02.8-A)

## 1. Política CORS (`server/security/http.ts`)

- **Allowlist explícita** via `ALLOWED_ORIGINS` (origens separadas por vírgula).
- **Wildcard `*` proibido**: `parseAllowedOrigins` lança erro se `*` for informado.
- **Padrão fechado**: sem `ALLOWED_ORIGINS`, qualquer requisição browser cross-origin recebe `403 CORS_ORIGIN_DENIED` e não recebe `Access-Control-Allow-Origin`.
- **Preflight (`OPTIONS`)**: retorna `204` somente para origens autorizadas com:
  - `Access-Control-Allow-Origin: <origem exata>`
  - `Vary: Origin`
  - `Access-Control-Allow-Credentials: true`
  - `Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS`
  - `Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With`
  - `Access-Control-Max-Age: 600`

## 2. Cabeçalhos de Segurança e Proteção HTTP

- `x-powered-by` desabilitado.
- `X-Content-Type-Options: nosniff`
- `X-DNS-Prefetch-Control: off`
- `Referrer-Policy: no-referrer`
- `X-Permitted-Cross-Domain-Policies: none`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin` (API) / `cross-origin` (assets estáticos)
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'` (rotas `/api/v1/*`)
- `Cache-Control: no-store` e `Pragma: no-cache` (rotas `/api/v1/*`)
- Métodos restritos a `GET, POST, PATCH, DELETE, OPTIONS, HEAD` (`405 METHOD_NOT_ALLOWED`).
- Limite de payload JSON `256kb` (`JSON_BODY_LIMIT`, retornando `413 PAYLOAD_TOO_LARGE`).
- Rate limiting em janela deslizante (`120/min` leitura, `30/min` escrita por `sub` ou IP, retornando `429 RATE_LIMIT_EXCEEDED` + `Retry-After`).

## 3. HTTPS e Proxy Reverso

- **HSTS** (`Strict-Transport-Security: max-age=31536000; includeSubDomains`) é emitido **somente** quando `ENABLE_HSTS=true` **e** `req.secure === true`.
- **Redirecionamento HTTP → HTTPS (`308`)** é ativado **somente** quando `NODE_ENV=production` **e** `FORCE_HTTPS_REDIRECT=true` (com validação estrita do cabeçalho `Host`).
- `TRUST_PROXY` inicia `false` e deve ser definido (ex.: `1` ou CIDR) somente atrás de proxy reverso TLS confiável.
- **Cookies**: não utilizados atualmente (arquitetura preparada para `Authorization: Bearer` em memória). Caso cookies sejam adotados futuramente, usar `HttpOnly; Secure; SameSite=None; Partitioned` + verificação de `Origin` em mutações.

## 4. Pendências Externas de Infraestrutura

- Domínio oficial HTTPS do backend (`baseUrl` do Core) e domínio oficial do frontend (`ALLOWED_ORIGINS`).
- Certificado TLS gerenciado na infraestrutura (nenhum certificado fictício foi gerado).
- Rate limiting distribuído (ex.: Redis / WAF / API Gateway) para múltiplas instâncias em produção.
