import 'dotenv/config';
import { getDb, initSchema, initSqlEngine } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);

await initSqlEngine();
const db = getDb();
initSchema(db);
seedDatabase(db);

const app = createApp(db);

app.listen(PORT, () => {
  console.log(`Viaz Tyres Marketing ERP API running on http://localhost:${PORT}/api/v1`);
});
