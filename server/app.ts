import express from 'express';
import type { KnightDb } from './db/connection.ts';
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

export function createApp(db: KnightDb) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use('/health', createHealthRouter(db));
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
