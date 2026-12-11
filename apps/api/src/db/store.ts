import fs from 'node:fs';
import path from 'node:path';

export interface StoreData {
  territories: any[];
  users: any[];
  sessions: any[];
  password_reset_tokens: any[];
  dealers: any[];
  products: any[];
  attendance: any[];
  location_pings: any[];
  tour_plans: any[];
  tour_plan_items: any[];
  dealer_visits: any[];
  sales_orders: any[];
  sales_order_items: any[];
  collections: any[];
  followups: any[];
  followup_history: any[];
  sales_targets: any[];
  notifications: any[];
  idempotency_keys: any[];
  settings: Record<string, unknown>;
  import_jobs: any[];
  audit_logs: any[];
}

function emptyData(): StoreData {
  return {
    territories: [],
    users: [],
    sessions: [],
    password_reset_tokens: [],
    dealers: [],
    products: [],
    attendance: [],
    location_pings: [],
    tour_plans: [],
    tour_plan_items: [],
    dealer_visits: [],
    sales_orders: [],
    sales_order_items: [],
    collections: [],
    followups: [],
    followup_history: [],
    sales_targets: [],
    notifications: [],
    idempotency_keys: [],
    settings: {},
    import_jobs: [],
    audit_logs: [],
  };
}

export class JsonStore {
  public data: StoreData;
  private filePath: string;

  constructor(customPath?: string) {
    this.filePath =
      customPath ||
      process.env.DB_JSON_PATH ||
      (process.env.VERCEL ? '/tmp/viaz_erp.json' : path.resolve(process.cwd(), 'data/viaz_erp.json'));

    if (this.filePath !== ':memory:' && fs.existsSync(this.filePath)) {
      try {
        this.data = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoreData;
        return;
      } catch {
        // fall through to emptyData
      }
    }
    this.data = emptyData();
  }

  save(): void {
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2));
    }
  }
}

export type DatabaseSync = JsonStore;

let storeInstance: JsonStore | null = null;

export function getStore(customPath?: string): JsonStore {
  if (storeInstance && !customPath) return storeInstance;
  const s = new JsonStore(customPath);
  if (!customPath) storeInstance = s;
  return s;
}
