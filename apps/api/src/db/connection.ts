import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = process.env.VERCEL
  ? '/tmp/viaz_erp.db'
  : path.resolve(__dirname, '../../data/viaz_erp.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance && !customPath) {
    return dbInstance;
  }
  const dbPath = customPath || process.env.DB_SQLITE_PATH || defaultDbPath;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function initSchema(db: DatabaseSync): void {
  const candidates = [
    path.resolve(__dirname, '../../../../database/schema.sql'),
    path.resolve(process.cwd(), '../../database/schema.sql'),
    path.resolve(process.cwd(), 'database/schema.sql'),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new Error('Could not locate database/schema.sql');
  }
  const sql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(sql);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
