import { getStore } from './db/store.js';
import { seedStore } from './db/seed.js';
import { createApp } from './app.js';

const store = getStore();
seedStore(store);

const app = createApp(store);

export default app;
