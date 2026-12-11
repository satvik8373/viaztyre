export const SCHEMA_SQL = `-- Viaz Tyres Marketing ERP — Production-Ready Relational Schema (SQLite / PostgreSQL / MySQL adaptable)
-- All timestamps stored in UTC ISO-8601; rendered in Asia/Kolkata on clients.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS territories (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Gujarat',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'staff', 'accounts')),
  permissions_json TEXT NOT NULL DEFAULT '[]',
  manager_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  territory_id TEXT REFERENCES territories(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  work_window_start TEXT DEFAULT '09:00',
  work_window_end TEXT DEFAULT '19:30',
  privacy_notice_accepted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  device_info TEXT,
  ip_address TEXT,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dealers (
  id TEXT PRIMARY KEY,
  dealer_code TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  dealer_type TEXT NOT NULL CHECK (dealer_type IN ('distributor', 'retailer', 'fleet', 'prospect')),
  contact_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  gstin TEXT,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Gujarat',
  pincode TEXT,
  latitude REAL,
  longitude REAL,
  territory_id TEXT REFERENCES territories(id) ON DELETE SET NULL,
  assigned_staff_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'prospect', 'inactive', 'rejected')),
  manual_balance REAL NOT NULL DEFAULT 0,
  notes TEXT,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  product_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bicycle_tyre', 'butyl_tube', 'lubricant', 'grease', 'repair_kit')),
  tyre_size TEXT NOT NULL,
  pattern_model TEXT,
  valve_type TEXT,
  unit TEXT NOT NULL CHECK (unit IN ('nos', 'pcs', 'box', 'litre', 'kg')),
  base_rate REAL NOT NULL CHECK (base_rate >= 0),
  gst_rate REAL NOT NULL DEFAULT 18,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,
  check_in_at TEXT NOT NULL,
  check_in_device_at TEXT,
  check_in_lat REAL,
  check_in_lng REAL,
  check_in_accuracy_m REAL,
  check_in_selfie_url TEXT,
  check_out_at TEXT,
  check_out_device_at TEXT,
  check_out_lat REAL,
  check_out_lng REAL,
  check_out_accuracy_m REAL,
  working_minutes INTEGER DEFAULT 0,
  gps_exception_reason TEXT,
  exception_status TEXT NOT NULL DEFAULT 'none' CHECK (exception_status IN ('none', 'pending', 'approved', 'rejected')),
  exception_reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  exception_reviewed_at TEXT,
  exception_review_notes TEXT,
  status TEXT NOT NULL DEFAULT 'checked_in' CHECK (status IN ('checked_in', 'checked_out')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS location_pings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendance_id TEXT NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  accuracy_m REAL,
  speed_mps REAL,
  battery_pct INTEGER,
  is_low_accuracy INTEGER NOT NULL DEFAULT 0,
  is_mock_flagged INTEGER NOT NULL DEFAULT 0,
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tour_plans (
  id TEXT PRIMARY KEY,
  plan_date TEXT NOT NULL,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'published', 'completed')),
  notes TEXT,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(staff_id, plan_date)
);

CREATE TABLE IF NOT EXISTS tour_plan_items (
  id TEXT PRIMARY KEY,
  tour_plan_id TEXT NOT NULL REFERENCES tour_plans(id) ON DELETE CASCADE,
  dealer_id TEXT NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'visited', 'skipped')),
  skip_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dealer_visits (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dealer_id TEXT NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  tour_plan_item_id TEXT REFERENCES tour_plan_items(id) ON DELETE SET NULL,
  is_planned INTEGER NOT NULL DEFAULT 1,
  unplanned_reason TEXT,
  check_in_at TEXT NOT NULL,
  check_in_lat REAL,
  check_in_lng REAL,
  check_in_accuracy_m REAL,
  check_out_at TEXT,
  purpose TEXT NOT NULL,
  outcome TEXT CHECK (outcome IN ('productive', 'order_taken', 'collection_done', 'follow_up_needed', 'no_order', 'shop_closed')),
  notes TEXT,
  attachment_url TEXT,
  next_followup_at TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'approved', 'rejected', 'corrected')),
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_reason TEXT,
  submitted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  dealer_id TEXT NOT NULL REFERENCES dealers(id) ON DELETE RESTRICT,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  visit_id TEXT REFERENCES dealer_visits(id) ON DELETE SET NULL,
  order_date TEXT NOT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  discount_total REAL NOT NULL DEFAULT 0,
  tax_total REAL NOT NULL DEFAULT 0,
  grand_total REAL NOT NULL DEFAULT 0,
  reference_no TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'cancelled')),
  idempotency_key TEXT UNIQUE,
  device_recorded_at TEXT,
  submitted_at TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_reason TEXT,
  cancelled_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  cancelled_at TEXT,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_rate REAL NOT NULL CHECK (unit_rate >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate REAL NOT NULL DEFAULT 18,
  tax_amount REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  collection_number TEXT NOT NULL UNIQUE,
  dealer_id TEXT NOT NULL REFERENCES dealers(id) ON DELETE RESTRICT,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_id TEXT REFERENCES sales_orders(id) ON DELETE SET NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  collection_date TEXT NOT NULL,
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('cash', 'upi', 'neft_rtgs', 'cheque', 'dd')),
  reference_no TEXT,
  proof_url TEXT,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'rejected', 'reversed')),
  idempotency_key TEXT UNIQUE,
  device_recorded_at TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TEXT,
  review_reason TEXT,
  reversed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reversed_at TEXT,
  reversal_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS followups (
  id TEXT PRIMARY KEY,
  dealer_id TEXT NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visit_id TEXT REFERENCES dealer_visits(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  notes TEXT,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  completed_at TEXT,
  outcome_notes TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS followup_history (
  id TEXT PRIMARY KEY,
  followup_id TEXT NOT NULL REFERENCES followups(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  old_staff_id TEXT,
  new_staff_id TEXT,
  old_due_at TEXT,
  new_due_at TEXT,
  reason TEXT,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_targets (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  territory_id TEXT REFERENCES territories(id) ON DELETE SET NULL,
  period_type TEXT NOT NULL CHECK (period_type IN ('weekly', 'monthly')),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  target_order_value REAL NOT NULL DEFAULT 0,
  target_order_qty INTEGER NOT NULL DEFAULT 0,
  target_visits INTEGER NOT NULL DEFAULT 0,
  target_new_dealers INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS import_jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  success_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  errors_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'completed',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  old_values_json TEXT,
  new_values_json TEXT,
  ip_address TEXT,
  user_agent TEXT,
  correlation_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_manager ON users(manager_id);
CREATE INDEX IF NOT EXISTS idx_dealers_territory ON dealers(territory_id);
CREATE INDEX IF NOT EXISTS idx_dealers_staff ON dealers(assigned_staff_id);
CREATE INDEX IF NOT EXISTS idx_attendance_user_date ON attendance(user_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_pings_user_recorded ON location_pings(user_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_visits_staff_date ON dealer_visits(staff_id, check_in_at);
CREATE INDEX IF NOT EXISTS idx_orders_staff_status ON sales_orders(staff_id, status);
CREATE INDEX IF NOT EXISTS idx_collections_status ON collections(status);
CREATE INDEX IF NOT EXISTS idx_followups_staff_due ON followups(staff_id, due_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
`;
