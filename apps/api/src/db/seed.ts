import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import type { DatabaseSync } from './connection.js';
import { getDb, initSchema, initSqlEngine, type DatabaseSync } from './connection.js';

export function seedDatabase(db: DatabaseSync): void {
  const now = new Date();
  const isoNow = now.toISOString();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(now.getTime() - 86400000),
  );

  const existingOwner = db.prepare(`SELECT id FROM users WHERE email = ?`).get('owner@viaztyres.com');
  if (existingOwner) {
    return;
  }

  const passwordHash = bcrypt.hashSync('Viaz@2026', 10);

  // 1. Territories (Gujarat)
  const territories = [
    { id: 'ter-amd', code: 'GUJ-AMD', name: 'Ahmedabad & Gandhinagar', city: 'Ahmedabad', state: 'Gujarat' },
    { id: 'ter-meh', code: 'GUJ-MEH', name: 'Mehsana & Kadi Industrial', city: 'Mehsana', state: 'Gujarat' },
    { id: 'ter-raj', code: 'GUJ-RAJ', name: 'Rajkot & Saurashtra', city: 'Rajkot', state: 'Gujarat' },
    { id: 'ter-sur', code: 'GUJ-SUR', name: 'Surat & South Gujarat', city: 'Surat', state: 'Gujarat' },
    { id: 'ter-vad', code: 'GUJ-VAD', name: 'Vadodara & Central Gujarat', city: 'Vadodara', state: 'Gujarat' },
  ];

  const insertTerritory = db.prepare(
    `INSERT INTO territories (id, code, name, city, state, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const t of territories) {
    insertTerritory.run(t.id, t.code, t.name, t.city, t.state, isoNow, isoNow);
  }

  // 2. Users (Owner, Admin, Manager, Accounts, 4 Marketing Staff)
  const users = [
    {
      id: 'usr-owner',
      code: 'VT-001',
      name: 'Rajesh Patel',
      email: 'owner@viaztyres.com',
      phone: '9825000001',
      role: 'owner',
      perms: ['*'],
      manager_id: null,
      territory_id: 'ter-amd',
    },
    {
      id: 'usr-admin',
      code: 'VT-002',
      name: 'Neha Shah',
      email: 'admin@viaztyres.com',
      phone: '9825000002',
      role: 'admin',
      perms: ['staff.manage', 'dealers.manage', 'products.manage', 'tours.manage', 'orders.approve', 'reports.view', 'settings.manage'],
      manager_id: 'usr-owner',
      territory_id: 'ter-amd',
    },
    {
      id: 'usr-mgr-1',
      code: 'VT-003',
      name: 'Kiran Desai',
      email: 'manager@viaztyres.com',
      phone: '9825000003',
      role: 'manager',
      perms: ['tours.manage', 'visits.review', 'orders.approve', 'targets.manage', 'reports.view', 'tracking.view'],
      manager_id: 'usr-owner',
      territory_id: 'ter-amd',
    },
    {
      id: 'usr-acc-1',
      code: 'VT-004',
      name: 'Meera Joshi',
      email: 'accounts@viaztyres.com',
      phone: '9825000004',
      role: 'accounts',
      perms: ['collections.verify', 'collections.reverse', 'reports.view', 'orders.view'],
      manager_id: 'usr-owner',
      territory_id: 'ter-amd',
    },
    {
      id: 'usr-stf-1',
      code: 'VT-101',
      name: 'Arjun Prajapati',
      email: 'arjun@viaztyres.com',
      phone: '9825100101',
      role: 'staff',
      perms: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'],
      manager_id: 'usr-mgr-1',
      territory_id: 'ter-amd',
    },
    {
      id: 'usr-stf-2',
      code: 'VT-102',
      name: 'Bhavesh Chaudhary',
      email: 'bhavesh@viaztyres.com',
      phone: '9825100102',
      role: 'staff',
      perms: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'],
      manager_id: 'usr-mgr-1',
      territory_id: 'ter-meh',
    },
    {
      id: 'usr-stf-3',
      code: 'VT-103',
      name: 'Chirag Gohil',
      email: 'chirag@viaztyres.com',
      phone: '9825100103',
      role: 'staff',
      perms: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'],
      manager_id: 'usr-mgr-1',
      territory_id: 'ter-raj',
    },
    {
      id: 'usr-stf-4',
      code: 'VT-104',
      name: 'Darshan Solanki',
      email: 'darshan@viaztyres.com',
      phone: '9825100104',
      role: 'staff',
      perms: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'],
      manager_id: 'usr-mgr-1',
      territory_id: 'ter-sur',
    },
  ];

  const insertUser = db.prepare(
    `INSERT INTO users (id, employee_code, full_name, email, phone, password_hash, role, permissions_json, manager_id, territory_id, is_active, privacy_notice_accepted_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  );
  for (const u of users) {
    insertUser.run(
      u.id,
      u.code,
      u.name,
      u.email,
      u.phone,
      passwordHash,
      u.role,
      JSON.stringify(u.perms),
      u.manager_id,
      u.territory_id,
      isoNow,
      isoNow,
      isoNow,
    );
  }

  // 3. Products (Authentic Viaz Tyres Limited Catalogue from viaztyres.com)
  const products = [
    { id: 'prd-01', code: 'VT-BT-A1000-26', name: 'Viaz A-1000 Bicycle Tyre', cat: 'bicycle_tyre', size: '26x1.95', pattern: 'A-1000 Heavy Duty', valve: null, unit: 'nos', rate: 285, gst: 18 },
    { id: 'prd-02', code: 'VT-BT-EXP-26', name: 'Viaz Explorer City Bicycle Tyre', cat: 'bicycle_tyre', size: '26x1.75', pattern: 'Explorer', valve: null, unit: 'nos', rate: 245, gst: 18 },
    { id: 'prd-03', code: 'VT-BT-MTN-24', name: 'Viaz Mountain Off-Road Tyre', cat: 'bicycle_tyre', size: '24x2.125', pattern: 'Mountain', valve: null, unit: 'nos', rate: 295, gst: 18 },
    { id: 'prd-04', code: 'VT-TB-MC-100', name: 'Viaz Butyl Motorcycle Tube', cat: 'butyl_tube', size: '100/90-17', pattern: 'Butyl Moulded', valve: 'TR-4', unit: 'pcs', rate: 165, gst: 18 },
    { id: 'prd-05', code: 'VT-TB-MC-325', name: 'Viaz Heavy Motorcycle Tube', cat: 'butyl_tube', size: '3.25-19', pattern: 'Butyl Moulded', valve: 'TR-4', unit: 'pcs', rate: 195, gst: 18 },
    { id: 'prd-06', code: 'VT-TB-AR-400', name: 'Viaz Auto Rickshaw Butyl Tube', cat: 'butyl_tube', size: '4.00-8', pattern: 'Heavy Load 3W', valve: 'TR-13', unit: 'pcs', rate: 230, gst: 18 },
    { id: 'prd-07', code: 'VT-TB-ER-375', name: 'Viaz E-Rickshaw Butyl Tube', cat: 'butyl_tube', size: '3.75-12', pattern: 'EV Reinforced', valve: 'TR-13', unit: 'pcs', rate: 260, gst: 18 },
    { id: 'prd-08', code: 'VT-TB-TBR-1000', name: 'Viaz Truck/Bus Butyl Tube', cat: 'butyl_tube', size: '10.00-20', pattern: 'Commercial Fleet', valve: 'TR-78A', unit: 'pcs', rate: 1180, gst: 18 },
    { id: 'prd-09', code: 'VT-TB-FRM-136', name: 'Viaz Farm Tractor Rear Tube', cat: 'butyl_tube', size: '13.6-28', pattern: 'Agri Duty', valve: 'TR-218A', unit: 'pcs', rate: 1650, gst: 18 },
    { id: 'prd-10', code: 'VT-LUB-20W40', name: 'Viaz 4T Prime Engine Oil 20W-40', cat: 'lubricant', size: '1 Litre', pattern: 'API SL / JASO MA2', valve: null, unit: 'litre', rate: 340, gst: 18 },
    { id: 'prd-11', code: 'VT-GRS-MP3', name: 'Viaz Multi-Purpose Grease MP-3', cat: 'grease', size: '1 Kg Jar', pattern: 'Lithium Complex', valve: null, unit: 'kg', rate: 290, gst: 18 },
    { id: 'prd-12', code: 'VT-KIT-TL01', name: 'Viaz Tubeless Tyre Repair Kit', cat: 'repair_kit', size: 'Standard', pattern: 'Pro Puncture Kit', valve: null, unit: 'box', rate: 145, gst: 18 },
  ];

  const insertProduct = db.prepare(
    `INSERT INTO products (id, product_code, name, category, tyre_size, pattern_model, valve_type, unit, base_rate, gst_rate, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const p of products) {
    insertProduct.run(p.id, p.code, p.name, p.cat, p.size, p.pattern, p.valve, p.unit, p.rate, p.gst, isoNow, isoNow);
  }

  // 4. Dealers
  const dealers = [
    { id: 'dlr-01', code: 'DLR-AMD-001', name: 'Shree Ambica Tyre House', type: 'distributor', contact: 'Maheshbhai Patel', phone: '9824011101', gstin: '24AABCU9603R1ZM', addr: 'Sarkhej-Gandhinagar Hwy, Chharodi', city: 'Ahmedabad', pin: '382481', lat: 23.1286, lng: 72.5446, ter: 'ter-amd', staff: 'usr-stf-1', status: 'active', bal: 48500 },
    { id: 'dlr-02', code: 'DLR-AMD-002', name: 'Gujarat Auto & Tyre Agencies', type: 'retailer', contact: 'Suresh Parmar', phone: '9824011102', gstin: '24AADCG4412K1Z5', addr: 'Narol Cross Road, Narol', city: 'Ahmedabad', pin: '382405', lat: 22.9665, lng: 72.5831, ter: 'ter-amd', staff: 'usr-stf-1', status: 'active', bal: 18200 },
    { id: 'dlr-03', code: 'DLR-AMD-003', name: 'Mahalaxmi Cycle & Tube Centre', type: 'retailer', contact: 'Ramesh Modi', phone: '9824011103', gstin: '24AAEFM1120P1Z9', addr: 'Kalupur Station Road', city: 'Ahmedabad', pin: '380002', lat: 23.0273, lng: 72.6004, ter: 'ter-amd', staff: 'usr-stf-1', status: 'active', bal: 9400 },
    { id: 'dlr-04', code: 'DLR-MEH-001', name: 'Nandasan Highway Tyre Hub', type: 'distributor', contact: 'Jignesh Chaudhary', phone: '9824022201', gstin: '24AABCN8821D1Z2', addr: 'Nandasan-Dangarva Rd, Kadi', city: 'Mehsana', pin: '382705', lat: 23.3845, lng: 72.4167, ter: 'ter-meh', staff: 'usr-stf-2', status: 'active', bal: 62000 },
    { id: 'dlr-05', code: 'DLR-MEH-002', name: 'Kisan Agro Tyre & Tubes', type: 'retailer', contact: 'Harish Thakor', phone: '9824022202', gstin: '24AACKT7721Q1Z7', addr: 'Unjha Highway Market', city: 'Mehsana', pin: '384170', lat: 23.8035, lng: 72.3911, ter: 'ter-meh', staff: 'usr-stf-2', status: 'active', bal: 14500 },
    { id: 'dlr-06', code: 'DLR-RAJ-001', name: 'Saurashtra Fleet Tyres Pvt Ltd', type: 'fleet', contact: 'Pravin Jadeja', phone: '9824033301', gstin: '24AADCS9921H1Z1', addr: 'Gondal Road Industrial Area', city: 'Rajkot', pin: '360004', lat: 22.2644, lng: 70.7999, ter: 'ter-raj', staff: 'usr-stf-3', status: 'active', bal: 95000 },
    { id: 'dlr-07', code: 'DLR-SUR-001', name: 'Diamond City Tyre Distributors', type: 'distributor', contact: 'Nitinbhai Desai', phone: '9824044401', gstin: '24AABCD5512L1Z4', addr: 'Kamrej Char Rasta, NH-48', city: 'Surat', pin: '394185', lat: 21.2695, lng: 72.9571, ter: 'ter-sur', staff: 'usr-stf-4', status: 'active', bal: 41000 },
    { id: 'dlr-08', code: 'PROS-AMD-004', name: 'Bopal Mobility & EV Spares', type: 'prospect', contact: 'Krunal Dave', phone: '9824099901', gstin: null, addr: 'South Bopal Main Road', city: 'Ahmedabad', pin: '380058', lat: 23.0211, lng: 72.4632, ter: 'ter-amd', staff: 'usr-stf-1', status: 'prospect', bal: 0 },
  ];

  const insertDealer = db.prepare(
    `INSERT INTO dealers (id, dealer_code, business_name, dealer_type, contact_name, phone, gstin, address_line, city, state, pincode, latitude, longitude, territory_id, assigned_staff_id, created_by, status, manual_balance, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Gujarat', ?, ?, ?, ?, ?, 'usr-mgr-1', ?, ?, ?, ?)`,
  );
  for (const d of dealers) {
    insertDealer.run(
      d.id, d.code, d.name, d.type, d.contact, d.phone, d.gstin, d.addr, d.city, d.pin, d.lat, d.lng, d.ter, d.staff, d.status, d.bal, isoNow, isoNow,
    );
  }

  // 5. Attendance & Live Location Pings (Today)
  const checkIn1 = new Date(now.getTime() - 3 * 3600000).toISOString();
  const checkIn2 = new Date(now.getTime() - 2.5 * 3600000).toISOString();
  const checkIn3 = new Date(now.getTime() - 2 * 3600000).toISOString();

  const insertAtt = db.prepare(
    `INSERT INTO attendance (id, user_id, attendance_date, check_in_at, check_in_device_at, check_in_lat, check_in_lng, check_in_accuracy_m, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'checked_in', ?, ?)`,
  );
  insertAtt.run('att-1', 'usr-stf-1', today, checkIn1, checkIn1, 23.1286, 72.5446, 14, isoNow, isoNow);
  insertAtt.run('att-2', 'usr-stf-2', today, checkIn2, checkIn2, 23.3845, 72.4167, 22, isoNow, isoNow);
  insertAtt.run('att-3', 'usr-stf-3', today, checkIn3, checkIn3, 22.2644, 70.7999, 135, isoNow, isoNow);

  const insertPing = db.prepare(
    `INSERT INTO location_pings (id, user_id, attendance_id, latitude, longitude, accuracy_m, speed_mps, battery_pct, is_low_accuracy, is_mock_flagged, recorded_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  );
  insertPing.run('png-1', 'usr-stf-1', 'att-1', 23.0273, 72.6004, 15, 4.2, 82, 0, new Date(now.getTime() - 4 * 60000).toISOString(), new Date(now.getTime() - 4 * 60000).toISOString());
  insertPing.run('png-2', 'usr-stf-2', 'att-2', 23.4102, 72.4081, 25, 0.5, 71, 0, new Date(now.getTime() - 8 * 60000).toISOString(), new Date(now.getTime() - 8 * 60000).toISOString());
  insertPing.run('png-3', 'usr-stf-3', 'att-3', 22.2712, 70.7911, 140, 0.0, 44, 1, new Date(now.getTime() - 28 * 60000).toISOString(), new Date(now.getTime() - 28 * 60000).toISOString());

  // 6. Tour Plans & Items (Today)
  db.prepare(
    `INSERT INTO tour_plans (id, plan_date, staff_id, created_by, status, notes, approved_by, approved_at, created_at, updated_at)
     VALUES (?, ?, ?, 'usr-mgr-1', 'published', 'Ahmedabad North & Central key dealers', 'usr-mgr-1', ?, ?, ?)`,
  ).run('tp-1', today, 'usr-stf-1', isoNow, isoNow, isoNow);

  db.prepare(
    `INSERT INTO tour_plan_items (id, tour_plan_id, dealer_id, sequence_no, purpose, status, created_at, updated_at)
     VALUES (?, 'tp-1', ?, ?, ?, ?, ?, ?)`,
  ).run('tpi-1', 'dlr-01', 1, 'Order booking & butyl tube restock', 'visited', isoNow, isoNow);
  db.prepare(
    `INSERT INTO tour_plan_items (id, tour_plan_id, dealer_id, sequence_no, purpose, status, created_at, updated_at)
     VALUES (?, 'tp-1', ?, ?, ?, ?, ?, ?)`,
  ).run('tpi-2', 'dlr-02', 2, 'Payment collection & monthly target review', 'planned', isoNow, isoNow);
  db.prepare(
    `INSERT INTO tour_plan_items (id, tour_plan_id, dealer_id, sequence_no, purpose, status, created_at, updated_at)
     VALUES (?, 'tp-1', ?, ?, ?, ?, ?, ?)`,
  ).run('tpi-3', 'dlr-03', 3, 'Bicycle tyre seasonal scheme pitch', 'planned', isoNow, isoNow);

  // 7. Dealer Visits
  db.prepare(
    `INSERT INTO dealer_visits (id, staff_id, dealer_id, tour_plan_item_id, is_planned, check_in_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_out_at, purpose, outcome, notes, status, submitted_at, created_at, updated_at)
     VALUES ('vis-1', 'usr-stf-1', 'dlr-01', 'tpi-1', 1, ?, 23.1286, 72.5446, 14, ?, 'Order booking & butyl tube restock', 'order_taken', 'Dealer confirmed 100 pcs 100/90-17 tubes and 40 bicycle tyres.', 'submitted', ?, ?, ?)`,
  ).run(new Date(now.getTime() - 90 * 60000).toISOString(), new Date(now.getTime() - 60 * 60000).toISOString(), new Date(now.getTime() - 60 * 60000).toISOString(), isoNow, isoNow);

  // 8. Sales Orders + Items
  const ord1Sub = 165 * 100 + 285 * 40; // 16500 + 11400 = 27900
  const ord1Tax = Math.round(ord1Sub * 0.18);
  const ord1Tot = ord1Sub + ord1Tax;
  db.prepare(
    `INSERT INTO sales_orders (id, order_number, dealer_id, staff_id, visit_id, order_date, subtotal, discount_total, tax_total, grand_total, reference_no, notes, status, idempotency_key, submitted_at, created_at, updated_at)
     VALUES ('ord-1', 'ORD-2026-0001', 'dlr-01', 'usr-stf-1', 'vis-1', ?, ?, 0, ?, ?, 'PO-AMB-881', 'Urgent dispatch from Nandasan Plant 1', 'submitted', 'seed-idem-ord-1', ?, ?, ?)`,
  ).run(today, ord1Sub, ord1Tax, ord1Tot, isoNow, isoNow, isoNow);

  db.prepare(
    `INSERT INTO sales_order_items (id, order_id, product_id, quantity, unit_rate, discount_amount, tax_rate, tax_amount, line_total)
     VALUES ('oi-1', 'ord-1', 'prd-04', 100, 165, 0, 18, 2970, 19470)`,
  ).run();
  db.prepare(
    `INSERT INTO sales_order_items (id, order_id, product_id, quantity, unit_rate, discount_amount, tax_rate, tax_amount, line_total)
     VALUES ('oi-2', 'ord-1', 'prd-01', 40, 285, 0, 18, 2052, 13452)`,
  ).run();

  const ord2Sub = 1180 * 30; // 35400
  const ord2Tax = Math.round(ord2Sub * 0.18);
  const ord2Tot = ord2Sub + ord2Tax;
  db.prepare(
    `INSERT INTO sales_orders (id, order_number, dealer_id, staff_id, order_date, subtotal, discount_total, tax_total, grand_total, reference_no, notes, status, idempotency_key, submitted_at, reviewed_by, reviewed_at, created_at, updated_at)
     VALUES ('ord-2', 'ORD-2026-0002', 'dlr-06', 'usr-stf-3', ?, ?, 0, ?, ?, 'FLT-RAJ-19', 'Fleet commercial tubes', 'approved', 'seed-idem-ord-2', ?, 'usr-mgr-1', ?, ?, ?)`,
  ).run(yesterday, ord2Sub, ord2Tax, ord2Tot, isoNow, isoNow, isoNow, isoNow);

  db.prepare(
    `INSERT INTO sales_order_items (id, order_id, product_id, quantity, unit_rate, discount_amount, tax_rate, tax_amount, line_total)
     VALUES ('oi-3', 'ord-2', 'prd-08', 30, 1180, 0, 18, 6372, 41772)`,
  ).run();

  // 9. Collections
  db.prepare(
    `INSERT INTO collections (id, collection_number, dealer_id, staff_id, order_id, amount, collection_date, payment_mode, reference_no, remarks, status, idempotency_key, created_at, updated_at)
     VALUES ('col-1', 'COL-2026-0001', 'dlr-01', 'usr-stf-1', 'ord-1', 25000, ?, 'neft_rtgs', 'UTR4092817263', 'Part payment against previous balance', 'pending_verification', 'seed-idem-col-1', ?, ?)`,
  ).run(today, isoNow, isoNow);

  db.prepare(
    `INSERT INTO collections (id, collection_number, dealer_id, staff_id, order_id, amount, collection_date, payment_mode, reference_no, remarks, status, idempotency_key, verified_by, verified_at, created_at, updated_at)
     VALUES ('col-2', 'COL-2026-0002', 'dlr-06', 'usr-stf-3', 'ord-2', 41772, ?, 'upi', 'UPI6102938471', 'Full settlement of fleet order', 'verified', 'seed-idem-col-2', 'usr-acc-1', ?, ?, ?)`,
  ).run(yesterday, isoNow, isoNow, isoNow);

  // 10. Follow-ups (1 due today, 1 overdue)
  db.prepare(
    `INSERT INTO followups (id, dealer_id, staff_id, visit_id, subject, notes, due_at, status, created_by, created_at, updated_at)
     VALUES ('fup-1', 'dlr-02', 'usr-stf-1', null, 'Collect pending Rs 18,200 cheque', 'Dealer asked to visit after 3 PM IST', ?, 'open', 'usr-stf-1', ?, ?)`,
  ).run(`${today}T10:30:00.000Z`, isoNow, isoNow);

  db.prepare(
    `INSERT INTO followups (id, dealer_id, staff_id, visit_id, subject, notes, due_at, status, created_by, created_at, updated_at)
     VALUES ('fup-2', 'dlr-04', 'usr-stf-2', null, 'Confirm tractor tube quarterly rate', 'Overdue follow-up from yesterday', ?, 'open', 'usr-mgr-1', ?, ?)`,
  ).run(`${yesterday}T11:00:00.000Z`, isoNow, isoNow);

  // 11. Sales Targets (Current Month)
  const monthPrefix = today.slice(0, 7);
  const periodStart = `${monthPrefix}-01`;
  const periodEnd = `${monthPrefix}-31`;
  const insertTarget = db.prepare(
    `INSERT INTO sales_targets (id, staff_id, territory_id, period_type, period_start, period_end, target_order_value, target_order_qty, target_visits, target_new_dealers, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 'monthly', ?, ?, ?, ?, ?, ?, 'usr-mgr-1', ?, ?)`,
  );
  insertTarget.run('tgt-1', 'usr-stf-1', 'ter-amd', periodStart, periodEnd, 350000, 1200, 60, 4, isoNow, isoNow);
  insertTarget.run('tgt-2', 'usr-stf-2', 'ter-meh', periodStart, periodEnd, 280000, 900, 50, 3, isoNow, isoNow);
  insertTarget.run('tgt-3', 'usr-stf-3', 'ter-raj', periodStart, periodEnd, 420000, 1000, 45, 3, isoNow, isoNow);
  insertTarget.run('tgt-4', 'usr-stf-4', 'ter-sur', periodStart, periodEnd, 300000, 950, 50, 3, isoNow, isoNow);

  // 12. Settings
  const defaultSettings: Record<string, unknown> = {
    company_name: 'Viaz Tyres Limited',
    company_address: '605, Shilp Business Gateway, Nr. Nirma University, Chharodi, Ahmedabad - 382481, Gujarat',
    company_phone: '+91 931 343 6351',
    company_email: 'info@viaztyres.com',
    timezone: 'Asia/Kolkata',
    work_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    work_window_start: '09:00',
    work_window_end: '19:30',
    gps_ping_interval_seconds: 180,
    gps_low_accuracy_threshold_m: 100,
    gps_stale_threshold_minutes: 15,
    gps_retention_days: 180,
    order_auto_approve_threshold: 0,
    default_gst_rate: 18,
    tax_inclusive_mode: false,
    privacy_notice: 'Location is collected only during active duty hours after check-in and stops immediately upon check-out.',
  };

  const insertSetting = db.prepare(
    `INSERT INTO settings (key, value_json, updated_by, updated_at) VALUES (?, ?, 'usr-owner', ?)`,
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, JSON.stringify(v), isoNow);
  }

  // 13. Notifications & Audit Log
  db.prepare(
    `INSERT INTO notifications (id, user_id, event_type, title, body, entity_type, entity_id, is_read, created_at)
     VALUES (?, 'usr-mgr-1', 'order_submitted', 'New Order ORD-2026-0001', 'Arjun Prajapati submitted an order for Shree Ambica Tyre House (Rs 32,922).', 'sales_orders', 'ord-1', 0, ?)`,
  ).run(uuidv4(), isoNow);

  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, old_values_json, new_values_json, ip_address, correlation_id, created_at)
     VALUES (?, 'usr-owner', 'SYSTEM_SEED', 'system', 'seed', null, '{"status":"initialized"}', '127.0.0.1', ?, ?)`,
  ).run(uuidv4(), uuidv4(), isoNow);
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  await initSqlEngine();
  const db = getDb();
  initSchema(db);
  seedDatabase(db);
  console.log('Viaz Tyres Marketing ERP database initialized & seeded.');
}
