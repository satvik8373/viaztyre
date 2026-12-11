import fs from 'node:fs';
import path from 'node:path';
import { getDb, initSchema } from '../apps/api/src/db/connection.js';
import { seedDatabase } from '../apps/api/src/db/seed.js';
import { createApp } from '../apps/api/src/app.js';

if (!process.env.DB_SQLITE_PATH) {
  process.env.DB_SQLITE_PATH = '/tmp/viaz_erp.db';
}

const db = getDb();

// Ensure schema is initialized even if database/schema.sql is resolved from process.cwd()
try {
  initSchema(db);
} catch {
  const cwdSchema = path.resolve(process.cwd(), 'database/schema.sql');
  db.exec(fs.readFileSync(cwdSchema, 'utf8'));
}

seedDatabase(db);

const app = createApp(db);

export default app;
