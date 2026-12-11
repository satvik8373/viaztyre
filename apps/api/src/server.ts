import 'dotenv/config';
import { getStore } from './db/store.js';
import { seedStore } from './db/seed.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);

const store = getStore();
seedStore(store);

const app = createApp(store);

app.listen(PORT, () => {
  console.log(`Viaz Tyres Marketing ERP API running on http://localhost:${PORT}/api/v1`);
});
