import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SCHEMA_SQL } from './schemaSql.js';

const require = createRequire(import.meta.url);
let SQL: any = null;

export async function initSqlEngine(): Promise<void> {
  if (!SQL) {
    const initSqlJs = require('sql.js/dist/sql-wasm-inline.js') as () => Promise<any>;
    SQL = await initSqlJs();
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = process.env.VERCEL
  ? '/tmp/viaz_erp.db'
  : path.resolve(__dirname, '../../data/viaz_erp.db');

export interface PreparedStatement {
  get(...params: any[]): Record<string, unknown> | undefined;
  all(...params: any[]): Array<Record<string, unknown>>;
  run(...params: any[]): { changes: number };
}

export class SqliteDb {
  private db: any;
  private filePath: string;

  constructor(dbPath: string) {
    if (!SQL) {
      throw new Error('SQL engine not initialized. Call await initSqlEngine() first.');
    }
    this.filePath = dbPath;
    if (dbPath !== ':memory:' && fs.existsSync(dbPath)) {
      const buf = fs.readFileSync(dbPath);
      this.db = new SQL.Database(buf);
    } else {
      this.db = new SQL.Database();
    }
  }

  private persist(): void {
    if (this.filePath !== ':memory:') {
      const data = this.db.export() as Uint8Array;
      fs.writeFileSync(this.filePath, Buffer.from(data));
    }
  }

  exec(sql: string): void {
    const normalized = sql.replace(/BEGIN\s+IMMEDIATE/gi, 'BEGIN');
    this.db.run(normalized);
    if (!/^\s*(BEGIN|COMMIT|ROLLBACK|PRAGMA)/i.test(normalized)) {
      this.persist();
    }
    if (/^\s*COMMIT/i.test(normalized)) {
      this.persist();
    }
  }

  prepare(sql: string): PreparedStatement {
    const self = this;
    return {
      get(...params: any[]) {
        const stmt = self.db.prepare(sql);
        try {
          if (params.length > 0) stmt.bind(params);
          if (stmt.step()) {
            return stmt.getAsObject() as Record<string, unknown>;
          }
          return undefined;
        } finally {
          stmt.free();
        }
      },
      all(...params: any[]) {
        const stmt = self.db.prepare(sql);
        const rows: Array<Record<string, unknown>> = [];
        try {
          if (params.length > 0) stmt.bind(params);
          while (stmt.step()) {
            rows.push(stmt.getAsObject() as Record<string, unknown>);
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
      run(...params: any[]) {
        const stmt = self.db.prepare(sql);
        try {
          if (params.length > 0) stmt.bind(params);
          stmt.step();
          const changes = self.db.getRowsModified() as number;
          self.persist();
          return { changes };
        } finally {
          stmt.free();
        }
      },
    };
  }

  close(): void {
    this.persist();
    this.db.close();
  }
}

export type DatabaseSync = SqliteDb;

let dbInstance: SqliteDb | null = null;

export function getDb(customPath?: string): SqliteDb {
  if (dbInstance && !customPath) {
    return dbInstance;
  }
  const dbPath = customPath || process.env.DB_SQLITE_PATH || defaultDbPath;
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new SqliteDb(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function initSchema(db: SqliteDb): void {
  db.exec(SCHEMA_SQL);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
