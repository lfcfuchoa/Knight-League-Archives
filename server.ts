import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApp } from './server/app.ts';
import { openDatabase } from './server/db/connection.ts';
import { initializeSchema } from './server/db/schema.ts';
import { seedInitialData } from './server/db/seed.ts';
import { errorMiddleware } from './server/lib/errors.ts';

async function startServer() {
  const db = openDatabase();
  initializeSchema(db);
  const summary = seedInitialData(db);

  const app = createApp(db);
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(errorMiddleware);

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Knight League Core ativo em http://0.0.0.0:${port} | modalidades=${summary.modalitiesCount} | equipes=${summary.teamsCount} | draft2027=${summary.draftPicksCount}`
    );
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar Knight League Core:', err);
  process.exit(1);
});
