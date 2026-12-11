import 'dotenv/config';
import { getDb, initSchema } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';

const db = getDb();
initSchema(db);
seedDatabase(db);

const app = createApp(db);

export default app;
