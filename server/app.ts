import express from 'express';
import type { Request } from 'express';
import type { KnightDb } from './db/connection.ts';
import { recordAuditLog } from './lib/audit.ts';
import { errorMiddleware } from './lib/errors.ts';
import { createAthletesRouter } from './modules/athletes.ts';
import { createCompetitionsRouter } from './modules/competitions.ts';
import { createDocsRouter } from './modules/docs.ts';
import { createDraftRouter } from './modules/draft.ts';
import { createGameIsolationRouter } from './modules/game-isolation.ts';
import { createHealthRouter } from './modules/health.ts';
import { createMatchesRouter } from './modules/matches.ts';
import { createModalitiesRouter } from './modules/modalities.ts';
import { createPeopleRouter } from './modules/people.ts';
import { createPresidentsRouter } from './modules/presidents.ts';
import { createRatingsStatsRouter } from './modules/ratings-stats.ts';
import { createRostersRouter } from './modules/rosters.ts';
import { createRulesRouter } from './modules/rules.ts';
import { createSeasonsRouter } from './modules/seasons.ts';
import { createTeamsRouter } from './modules/teams.ts';
import {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
  UnconfiguredAuthProvider,
  type AuditDenialFn,
} from './security/auth.ts';
import { loadSecurityConfig, type SecurityConfig } from './security/config.ts';
import {
  createCorsMiddleware,
  createHttpsRedirectMiddleware,
  createMethodGuardMiddleware,
  createRateLimitMiddleware,
  createSecurityHeadersMiddleware,
} from './security/http.ts';
import { createSourceIsolationMiddleware } from './security/isolation.ts';
import { createAuthorizationMiddleware, hasPermission } from './security/rbac.ts';
import { sanitizeHeaderValue } from './security/sanitize.ts';
import type { AuthProvider } from './security/types.ts';

export interface CreateAppOptions {
  readonly authProvider?: AuthProvider;
  readonly securityConfig?: Partial<SecurityConfig>;
}

export function createApp(db: KnightDb, options: CreateAppOptions = {}) {
  const securityConfig = loadSecurityConfig(options.securityConfig);
  const authProvider = options.authProvider ?? new UnconfiguredAuthProvider();

  const recordSecurityDenial: AuditDenialFn = (req: Request, action, statusCode, reason) => {
    try {
      const cleanPath = (req.originalUrl || req.path).split('?')[0].slice(0, 200);
      recordAuditLog(db, {
        entityType: 'http_endpoint',
        entityId: `${req.method.toUpperCase()} ${cleanPath}`,
        action,
        after: {
          method: req.method.toUpperCase(),
          path: cleanPath,
          statusCode,
          reason,
          ip: req.ip ?? 'unknown',
          origin: sanitizeHeaderValue(req.header('origin')),
        },
        actor: req.auth?.subject ?? 'unauthenticated',
        source: req.auth?.system ?? 'UNAUTHENTICATED',
        reason,
      });
    } catch {
      // Never leak audit persistence internals back to callers
    }
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', securityConfig.trustProxy);
  app.use(createHttpsRedirectMiddleware(securityConfig));
  app.use(createSecurityHeadersMiddleware(securityConfig, false));

  const api = express.Router();
  api.use(createSecurityHeadersMiddleware(securityConfig, true));
  api.use(createMethodGuardMiddleware());
  api.use(createCorsMiddleware(securityConfig, recordSecurityDenial));
  api.use(express.json({ limit: securityConfig.jsonBodyLimit }));
  api.use(
    createRateLimitMiddleware({
      windowMs: securityConfig.rateLimitWindowMs,
      maxRequests: securityConfig.rateLimitMaxRequests,
      maxWriteRequests: securityConfig.rateLimitWriteMaxRequests,
      onDenial: recordSecurityDenial,
    })
  );

  // Health: payload minimo sem autenticacao; payload completo apenas para principal autorizado
  api.use(
    '/health',
    createOptionalAuthMiddleware(authProvider),
    createHealthRouter(db, (req) =>
      Boolean(req.auth && hasPermission(req.auth, 'official:read', securityConfig.roleBindings))
    )
  );

  // Todas as demais rotas /api/v1/* exigem autenticacao, isolamento e RBAC (negar por padrao)
  api.use(createRequireAuthMiddleware(authProvider, recordSecurityDenial));
  api.use(createSourceIsolationMiddleware(recordSecurityDenial));
  api.use(createAuthorizationMiddleware(securityConfig.roleBindings, recordSecurityDenial));

  api.use('/docs', createDocsRouter());
  api.use('/modalities', createModalitiesRouter(db));
  api.use('/teams', createTeamsRouter(db));
  api.use('/people', createPeopleRouter(db));
  api.use('/athletes', createAthletesRouter(db));
  api.use('/rosters', createRostersRouter(db));
  api.use('/presidents', createPresidentsRouter(db));
  api.use('/draft', createDraftRouter(db));
  api.use('/seasons', createSeasonsRouter(db));
  api.use('/competitions', createCompetitionsRouter(db));
  api.use('/matches', createMatchesRouter(db));
  api.use('/game-isolation', createGameIsolationRouter(db));
  api.use('/ratings-stats', createRatingsStatsRouter(db));
  api.use('/rules', createRulesRouter(db));

  api.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'ENDPOINT_NOT_FOUND',
        message: 'Endpoint da API Knight League Core nao encontrado.',
      },
    });
  });

  app.use('/api/v1', api);
  app.use('/api', errorMiddleware);

  return app;
}

