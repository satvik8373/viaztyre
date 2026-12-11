import express from 'express';

const rootApp = express();
let innerAppPromise: Promise<express.Express> | null = null;

rootApp.use(async (req, res, next) => {
  try {
    if (!innerAppPromise) {
      innerAppPromise = (async () => {
        const [{ getDb, initSchema, initSqlEngine }, { seedDatabase }, { createApp }] = await Promise.all([
          import('./db/connection.js'),
          import('./db/seed.js'),
          import('./app.js'),
        ]);
        await initSqlEngine();
        const db = getDb();
        initSchema(db);
        seedDatabase(db);
        return createApp(db);
      })();
    }
    const app = await innerAppPromise;
    return app(req, res, next);
  } catch (err) {
    innerAppPromise = null;
    const message = err instanceof Error ? err.stack || err.message : String(err);
    console.error('Vercel API init error:', message);
    res.status(500).json({ error: { code: 'API_INIT_ERROR', message } });
  }
});

export default rootApp;
