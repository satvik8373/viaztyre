import 'dotenv/config';
import express from 'express';
import { getDb, initSchema, initSqlEngine } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';

const rootApp = express();
let innerAppPromise: Promise<express.Express> | null = null;

rootApp.use(async (req, res, next) => {
  try {
    if (!innerAppPromise) {
      innerAppPromise = (async () => {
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
