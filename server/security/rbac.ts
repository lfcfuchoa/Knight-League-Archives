import type { NextFunction, Request, Response } from 'express';
import type { AuditDenialFn } from './auth.ts';
import type { AuthenticatedPrincipal, Permission } from './types.ts';

/**
 * Resolve permissoes efetivas exclusivamente no servidor a partir do principal
 * verificado e da tabela `roleBindings` configurada pelo servidor.
 * Qualquer ausencia de mapeamento resulta em ZERO permissoes (negar por padrao).
 */
export function resolveEffectivePermissions(
  principal: AuthenticatedPrincipal,
  roleBindings: Readonly<Record<string, readonly string[]>>
): Set<string> {
  const effective = new Set<string>();

  for (const perm of principal.permissions) {
    if (perm && typeof perm === 'string') {
      effective.add(perm.trim());
    }
  }

  for (const role of principal.roles) {
    const mapped = roleBindings[role];
    if (Array.isArray(mapped)) {
      for (const perm of mapped) {
        effective.add(perm);
      }
    }
  }

  return effective;
}

export function hasPermission(
  principal: AuthenticatedPrincipal,
  required: Permission,
  roleBindings: Readonly<Record<string, readonly string[]>>
): boolean {
  const effective = resolveEffectivePermissions(principal, roleBindings);
  if (effective.has(required)) return true;

  // Escopo administrativo cobre apenas dominios oficiais; nunca mistura Game com Oficial.
  if (effective.has('admin:system') && required.startsWith('official:')) {
    return true;
  }
  return false;
}

/**
 * Mapeia metodo HTTP + caminho relativo a `/api/v1` para a permissao obrigatoria.
 * Qualquer rota nao reconhecida recai em `admin:system` (negar por padrao).
 */
export function resolveRequiredPermission(method: string, path: string): Permission {
  const normalizedMethod = method.toUpperCase();
  const cleanPath = path.split('?')[0] || '/';
  const isRead = normalizedMethod === 'GET' || normalizedMethod === 'HEAD';

  // Canal isolado do Knight League Game
  if (cleanPath === '/game-isolation' || cleanPath.startsWith('/game-isolation/')) {
    return isRead ? 'game:sandbox:read' : 'game:sandbox:write';
  }

  // Documentacao interna da API e health completo
  if (cleanPath === '/docs' || cleanPath.startsWith('/docs/')) {
    return 'official:read';
  }
  if (cleanPath === '/health' || cleanPath === '/health/') {
    return 'official:read';
  }

  // Auditoria imutavel
  if (cleanPath === '/rules/audit-log' || cleanPath.startsWith('/rules/audit-log/')) {
    return 'official:audit:read';
  }

  // Regras e versionamento
  if (cleanPath === '/rules' || cleanPath.startsWith('/rules/')) {
    return isRead ? 'official:read' : 'official:rules:manage';
  }

  // Dados pessoais restritos (C14)
  if (cleanPath === '/people' || cleanPath.startsWith('/people/')) {
    return isRead ? 'official:people:pii:read' : 'official:people:pii:write';
  }

  // Operacoes sensiveis de resultados, status de partida, ratings e estatisticas oficiais
  if (!isRead) {
    if (
      /^\/matches\/[^/]+\/(result|status)\/?$/.test(cleanPath) ||
      /^\/ratings-stats\/ratings\/snapshots\/?$/.test(cleanPath) ||
      /^\/ratings-stats\/stats\/records\/?$/.test(cleanPath)
    ) {
      return 'official:results:write';
    }
  }

  // Demais dominios oficiais conhecidos
  const officialPrefixes = [
    '/modalities',
    '/teams',
    '/athletes',
    '/rosters',
    '/presidents',
    '/draft',
    '/seasons',
    '/competitions',
    '/matches',
    '/ratings-stats',
  ];

  if (
    officialPrefixes.some(
      (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
    )
  ) {
    return isRead ? 'official:read' : 'official:write';
  }

  // Qualquer rota desconhecida exige privilegio administrativo maximo (deny-by-default)
  return 'admin:system';
}

export function createAuthorizationMiddleware(
  roleBindings: Readonly<Record<string, readonly string[]>>,
  onDenial: AuditDenialFn
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const principal = req.auth;
    if (!principal) {
      onDenial(req, 'ACCESS_DENIED', 401, 'AUTHENTICATION_REQUIRED');
      res.status(401).json({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'Identidade autenticada obrigatoria para esta operacao.',
        },
      });
      return;
    }

    const required = resolveRequiredPermission(req.method, req.path);
    if (!hasPermission(principal, required, roleBindings)) {
      onDenial(req, 'ACCESS_DENIED', 403, `MISSING_PERMISSION:${required}`);
      res.status(403).json({
        error: {
          code: 'FORBIDDEN_INSUFFICIENT_PERMISSION',
          message: 'Permissao insuficiente para executar esta operacao.',
        },
      });
      return;
    }

    next();
  };
}
