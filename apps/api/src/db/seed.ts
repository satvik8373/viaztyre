import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { getStore, type JsonStore } from './store.js';

export function seedStore(store: JsonStore): void {
  if (store.data.users.some((u) => u.email === 'owner@viaztyres.com')) {
    return;
  }

  const now = new Date();
  const isoNow = now.toISOString();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(now.getTime() - 86400000),
  );

  const passwordHash = bcrypt.hashSync('Viaz@2026', 10);

  store.data.territories.push(
    { id: 'ter-amd', code: 'GUJ-AMD', name: 'Ahmedabad & Gandhinagar', city: 'Ahmedabad', state: 'Gujarat', is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'ter-meh', code: 'GUJ-MEH', name: 'Mehsana & Kadi Industrial', city: 'Mehsana', state: 'Gujarat', is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'ter-raj', code: 'GUJ-RAJ', name: 'Rajkot & Saurashtra', city: 'Rajkot', state: 'Gujarat', is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'ter-sur', code: 'GUJ-SUR', name: 'Surat & South Gujarat', city: 'Surat', state: 'Gujarat', is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'ter-vad', code: 'GUJ-VAD', name: 'Vadodara & Central Gujarat', city: 'Vadodara', state: 'Gujarat', is_active: 1, created_at: isoNow, updated_at: isoNow },
  );

  const usersSeed = [
    { id: 'usr-owner', employee_code: 'VT-001', full_name: 'Rajesh Patel', email: 'owner@viaztyres.com', phone: '9825000001', role: 'owner', permissions: ['*'], manager_id: null, territory_id: 'ter-amd' },
    { id: 'usr-admin', employee_code: 'VT-002', full_name: 'Neha Shah', email: 'admin@viaztyres.com', phone: '9825000002', role: 'admin', permissions: ['staff.manage', 'dealers.manage', 'products.manage', 'tours.manage', 'orders.approve', 'reports.view', 'settings.manage'], manager_id: 'usr-owner', territory_id: 'ter-amd' },
    { id: 'usr-mgr-1', employee_code: 'VT-003', full_name: 'Kiran Desai', email: 'manager@viaztyres.com', phone: '9825000003', role: 'manager', permissions: ['tours.manage', 'visits.review', 'orders.approve', 'targets.manage', 'reports.view', 'tracking.view'], manager_id: 'usr-owner', territory_id: 'ter-amd' },
    { id: 'usr-acc-1', employee_code: 'VT-004', full_name: 'Meera Joshi', email: 'accounts@viaztyres.com', phone: '9825000004', role: 'accounts', permissions: ['collections.verify', 'collections.reverse', 'reports.view', 'orders.view'], manager_id: 'usr-owner', territory_id: 'ter-amd' },
    { id: 'usr-stf-1', employee_code: 'VT-101', full_name: 'Arjun Prajapati', email: 'arjun@viaztyres.com', phone: '9825100101', role: 'staff', permissions: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'], manager_id: 'usr-mgr-1', territory_id: 'ter-amd' },
    { id: 'usr-stf-2', employee_code: 'VT-102', full_name: 'Bhavesh Chaudhary', email: 'bhavesh@viaztyres.com', phone: '9825100102', role: 'staff', permissions: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'], manager_id: 'usr-mgr-1', territory_id: 'ter-meh' },
    { id: 'usr-stf-3', employee_code: 'VT-103', full_name: 'Chirag Gohil', email: 'chirag@viaztyres.com', phone: '9825100103', role: 'staff', permissions: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'], manager_id: 'usr-mgr-1', territory_id: 'ter-raj' },
    { id: 'usr-stf-4', employee_code: 'VT-104', full_name: 'Darshan Solanki', email: 'darshan@viaztyres.com', phone: '9825100104', role: 'staff', permissions: ['field.checkin', 'field.visits', 'field.orders', 'field.collections', 'field.followups'], manager_id: 'usr-mgr-1', territory_id: 'ter-sur' },
  ];

  for (const u of usersSeed) {
    store.data.users.push({
      ...u,
      password_hash: passwordHash,
      permissions_json: JSON.stringify(u.permissions),
      is_active: 1,
      work_window_start: '09:00',
      work_window_end: '19:30',
      privacy_notice_accepted_at: isoNow,
      created_at: isoNow,
      updated_at: isoNow,
    });
  }

  store.data.products.push(
    { id: 'prd-01', product_code: 'VT-BT-A1000-26', name: 'Viaz A-1000 Bicycle Tyre', category: 'bicycle_tyre', tyre_size: '26x1.95', pattern_model: 'A-1000 Heavy Duty', valve_type: null, unit: 'nos', base_rate: 285, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-02', product_code: 'VT-BT-EXP-26', name: 'Viaz Explorer City Bicycle Tyre', category: 'bicycle_tyre', tyre_size: '26x1.75', pattern_model: 'Explorer', valve_type: null, unit: 'nos', base_rate: 245, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-03', product_code: 'VT-BT-MTN-24', name: 'Viaz Mountain Off-Road Tyre', category: 'bicycle_tyre', tyre_size: '24x2.125', pattern_model: 'Mountain', valve_type: null, unit: 'nos', base_rate: 295, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-04', product_code: 'VT-TB-MC-100', name: 'Viaz Butyl Motorcycle Tube', category: 'butyl_tube', tyre_size: '100/90-17', pattern_model: 'Butyl Moulded', valve_type: 'TR-4', unit: 'pcs', base_rate: 165, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-05', product_code: 'VT-TB-MC-325', name: 'Viaz Heavy Motorcycle Tube', category: 'butyl_tube', tyre_size: '3.25-19', pattern_model: 'Butyl Moulded', valve_type: 'TR-4', unit: 'pcs', base_rate: 195, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-06', product_code: 'VT-TB-AR-400', name: 'Viaz Auto Rickshaw Butyl Tube', category: 'butyl_tube', tyre_size: '4.00-8', pattern_model: 'Heavy Load 3W', valve_type: 'TR-13', unit: 'pcs', base_rate: 230, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-07', product_code: 'VT-TB-ER-375', name: 'Viaz E-Rickshaw Butyl Tube', category: 'butyl_tube', tyre_size: '3.75-12', pattern_model: 'EV Reinforced', valve_type: 'TR-13', unit: 'pcs', base_rate: 260, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-08', product_code: 'VT-TB-TBR-1000', name: 'Viaz Truck/Bus Butyl Tube', category: 'butyl_tube', tyre_size: '10.00-20', pattern_model: 'Commercial Fleet', valve_type: 'TR-78A', unit: 'pcs', base_rate: 1180, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-09', product_code: 'VT-TB-FRM-136', name: 'Viaz Farm Tractor Rear Tube', category: 'butyl_tube', tyre_size: '13.6-28', pattern_model: 'Agri Duty', valve_type: 'TR-218A', unit: 'pcs', base_rate: 1650, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-10', product_code: 'VT-LUB-20W40', name: 'Viaz 4T Prime Engine Oil 20W-40', category: 'lubricant', tyre_size: '1 Litre', pattern_model: 'API SL / JASO MA2', valve_type: null, unit: 'litre', base_rate: 340, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-11', product_code: 'VT-GRS-MP3', name: 'Viaz Multi-Purpose Grease MP-3', category: 'grease', tyre_size: '1 Kg Jar', pattern_model: 'Lithium Complex', valve_type: null, unit: 'kg', base_rate: 290, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
    { id: 'prd-12', product_code: 'VT-KIT-TL01', name: 'Viaz Tubeless Tyre Repair Kit', category: 'repair_kit', tyre_size: 'Standard', pattern_model: 'Pro Puncture Kit', valve_type: null, unit: 'box', base_rate: 145, gst_rate: 18, is_active: 1, created_at: isoNow, updated_at: isoNow },
  );

  store.data.dealers.push(
    { id: 'dlr-01', dealer_code: 'DLR-AMD-001', business_name: 'Shree Ambica Tyre House', dealer_type: 'distributor', contact_name: 'Maheshbhai Patel', phone: '9824011101', email: null, gstin: '24AABCU9603R1ZM', address_line: 'Sarkhej-Gandhinagar Hwy, Chharodi', city: 'Ahmedabad', state: 'Gujarat', pincode: '382481', latitude: 23.1286, longitude: 72.5446, territory_id: 'ter-amd', assigned_staff_id: 'usr-stf-1', created_by: 'usr-mgr-1', status: 'active', manual_balance: 48500, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-02', dealer_code: 'DLR-AMD-002', business_name: 'Gujarat Auto & Tyre Agencies', dealer_type: 'retailer', contact_name: 'Suresh Parmar', phone: '9824011102', email: null, gstin: '24AADCG4412K1Z5', address_line: 'Narol Cross Road, Narol', city: 'Ahmedabad', state: 'Gujarat', pincode: '382405', latitude: 22.9665, longitude: 72.5831, territory_id: 'ter-amd', assigned_staff_id: 'usr-stf-1', created_by: 'usr-mgr-1', status: 'active', manual_balance: 18200, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-03', dealer_code: 'DLR-AMD-003', business_name: 'Mahalaxmi Cycle & Tube Centre', dealer_type: 'retailer', contact_name: 'Ramesh Modi', phone: '9824011103', email: null, gstin: '24AAEFM1120P1Z9', address_line: 'Kalupur Station Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380002', latitude: 23.0273, longitude: 72.6004, territory_id: 'ter-amd', assigned_staff_id: 'usr-stf-1', created_by: 'usr-mgr-1', status: 'active', manual_balance: 9400, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-04', dealer_code: 'DLR-MEH-001', business_name: 'Nandasan Highway Tyre Hub', dealer_type: 'distributor', contact_name: 'Jignesh Chaudhary', phone: '9824022201', email: null, gstin: '24AABCN8821D1Z2', address_line: 'Nandasan-Dangarva Rd, Kadi', city: 'Mehsana', state: 'Gujarat', pincode: '382705', latitude: 23.3845, longitude: 72.4167, territory_id: 'ter-meh', assigned_staff_id: 'usr-stf-2', created_by: 'usr-mgr-1', status: 'active', manual_balance: 62000, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-05', dealer_code: 'DLR-MEH-002', business_name: 'Kisan Agro Tyre & Tubes', dealer_type: 'retailer', contact_name: 'Harish Thakor', phone: '9824022202', email: null, gstin: '24AACKT7721Q1Z7', address_line: 'Unjha Highway Market', city: 'Mehsana', state: 'Gujarat', pincode: '384170', latitude: 23.8035, longitude: 72.3911, territory_id: 'ter-meh', assigned_staff_id: 'usr-stf-2', created_by: 'usr-mgr-1', status: 'active', manual_balance: 14500, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-06', dealer_code: 'DLR-RAJ-001', business_name: 'Saurashtra Fleet Tyres Pvt Ltd', dealer_type: 'fleet', contact_name: 'Pravin Jadeja', phone: '9824033301', email: null, gstin: '24AADCS9921H1Z1', address_line: 'Gondal Road Industrial Area', city: 'Rajkot', state: 'Gujarat', pincode: '360004', latitude: 22.2644, longitude: 70.7999, territory_id: 'ter-raj', assigned_staff_id: 'usr-stf-3', created_by: 'usr-mgr-1', status: 'active', manual_balance: 95000, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-07', dealer_code: 'DLR-SUR-001', business_name: 'Diamond City Tyre Distributors', dealer_type: 'distributor', contact_name: 'Nitinbhai Desai', phone: '9824044401', email: null, gstin: '24AABCD5512L1Z4', address_line: 'Kamrej Char Rasta, NH-48', city: 'Surat', state: 'Gujarat', pincode: '394185', latitude: 21.2695, longitude: 72.9571, territory_id: 'ter-sur', assigned_staff_id: 'usr-stf-4', created_by: 'usr-mgr-1', status: 'active', manual_balance: 41000, notes: null, created_at: isoNow, updated_at: isoNow },
    { id: 'dlr-08', dealer_code: 'PROS-AMD-004', business_name: 'Bopal Mobility & EV Spares', dealer_type: 'prospect', contact_name: 'Krunal Dave', phone: '9824099901', email: null, gstin: null, address_line: 'South Bopal Main Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380058', latitude: 23.0211, longitude: 72.4632, territory_id: 'ter-amd', assigned_staff_id: 'usr-stf-1', created_by: 'usr-mgr-1', status: 'prospect', manual_balance: 0, notes: null, created_at: isoNow, updated_at: isoNow },
  );

  const checkIn1 = new Date(now.getTime() - 3 * 3600000).toISOString();
  const checkIn2 = new Date(now.getTime() - 2.5 * 3600000).toISOString();
  const checkIn3 = new Date(now.getTime() - 2 * 3600000).toISOString();

  store.data.attendance.push(
    { id: 'att-1', user_id: 'usr-stf-1', attendance_date: today, check_in_at: checkIn1, check_in_device_at: checkIn1, check_in_lat: 23.1286, check_in_lng: 72.5446, check_in_accuracy_m: 14, check_out_at: null, working_minutes: 0, gps_exception_reason: null, exception_status: 'none', status: 'checked_in', created_at: isoNow, updated_at: isoNow },
    { id: 'att-2', user_id: 'usr-stf-2', attendance_date: today, check_in_at: checkIn2, check_in_device_at: checkIn2, check_in_lat: 23.3845, check_in_lng: 72.4167, check_in_accuracy_m: 22, check_out_at: null, working_minutes: 0, gps_exception_reason: null, exception_status: 'none', status: 'checked_in', created_at: isoNow, updated_at: isoNow },
    { id: 'att-3', user_id: 'usr-stf-3', attendance_date: today, check_in_at: checkIn3, check_in_device_at: checkIn3, check_in_lat: 22.2644, check_in_lng: 70.7999, check_in_accuracy_m: 135, check_out_at: null, working_minutes: 0, gps_exception_reason: null, exception_status: 'none', status: 'checked_in', created_at: isoNow, updated_at: isoNow },
  );

  store.data.location_pings.push(
    { id: 'png-1', user_id: 'usr-stf-1', attendance_id: 'att-1', latitude: 23.0273, longitude: 72.6004, accuracy_m: 15, speed_mps: 4.2, battery_pct: 82, is_low_accuracy: 0, is_mock_flagged: 0, recorded_at: new Date(now.getTime() - 4 * 60000).toISOString(), received_at: new Date(now.getTime() - 4 * 60000).toISOString() },
    { id: 'png-2', user_id: 'usr-stf-2', attendance_id: 'att-2', latitude: 23.4102, longitude: 72.4081, accuracy_m: 25, speed_mps: 0.5, battery_pct: 71, is_low_accuracy: 0, is_mock_flagged: 0, recorded_at: new Date(now.getTime() - 8 * 60000).toISOString(), received_at: new Date(now.getTime() - 8 * 60000).toISOString() },
    { id: 'png-3', user_id: 'usr-stf-3', attendance_id: 'att-3', latitude: 22.2712, longitude: 70.7911, accuracy_m: 140, speed_mps: 0.0, battery_pct: 44, is_low_accuracy: 1, is_mock_flagged: 0, recorded_at: new Date(now.getTime() - 28 * 60000).toISOString(), received_at: new Date(now.getTime() - 28 * 60000).toISOString() },
  );

  store.data.tour_plans.push({
    id: 'tp-1',
    plan_date: today,
    staff_id: 'usr-stf-1',
    created_by: 'usr-mgr-1',
    status: 'published',
    notes: 'Ahmedabad North & Central key dealers',
    approved_by: 'usr-mgr-1',
    approved_at: isoNow,
    created_at: isoNow,
    updated_at: isoNow,
  });

  store.data.tour_plan_items.push(
    { id: 'tpi-1', tour_plan_id: 'tp-1', dealer_id: 'dlr-01', sequence_no: 1, purpose: 'Order booking & butyl tube restock', status: 'visited', skip_reason: null, created_at: isoNow, updated_at: isoNow },
    { id: 'tpi-2', tour_plan_id: 'tp-1', dealer_id: 'dlr-02', sequence_no: 2, purpose: 'Payment collection & monthly target review', status: 'planned', skip_reason: null, created_at: isoNow, updated_at: isoNow },
    { id: 'tpi-3', tour_plan_id: 'tp-1', dealer_id: 'dlr-03', sequence_no: 3, purpose: 'Bicycle tyre seasonal scheme pitch', status: 'planned', skip_reason: null, created_at: isoNow, updated_at: isoNow },
  );

  store.data.dealer_visits.push({
    id: 'vis-1',
    staff_id: 'usr-stf-1',
    dealer_id: 'dlr-01',
    tour_plan_item_id: 'tpi-1',
    is_planned: 1,
    unplanned_reason: null,
    check_in_at: new Date(now.getTime() - 90 * 60000).toISOString(),
    check_in_lat: 23.1286,
    check_in_lng: 72.5446,
    check_in_accuracy_m: 14,
    check_out_at: new Date(now.getTime() - 60 * 60000).toISOString(),
    purpose: 'Order booking & butyl tube restock',
    outcome: 'order_taken',
    notes: 'Dealer confirmed 100 pcs 100/90-17 tubes and 40 bicycle tyres.',
    status: 'submitted',
    submitted_at: new Date(now.getTime() - 60 * 60000).toISOString(),
    created_at: isoNow,
    updated_at: isoNow,
  });

  const ord1Sub = 165 * 100 + 285 * 40;
  const ord1Tax = Math.round(ord1Sub * 0.18);
  const ord1Tot = ord1Sub + ord1Tax;
  store.data.sales_orders.push({
    id: 'ord-1',
    order_number: 'ORD-2026-0001',
    dealer_id: 'dlr-01',
    staff_id: 'usr-stf-1',
    visit_id: 'vis-1',
    order_date: today,
    subtotal: ord1Sub,
    discount_total: 0,
    tax_total: ord1Tax,
    grand_total: ord1Tot,
    reference_no: 'PO-AMB-881',
    notes: 'Urgent dispatch from Nandasan Plant 1',
    status: 'submitted',
    idempotency_key: 'seed-idem-ord-1',
    submitted_at: isoNow,
    created_at: isoNow,
    updated_at: isoNow,
  });

  store.data.sales_order_items.push(
    { id: 'oi-1', order_id: 'ord-1', product_id: 'prd-04', quantity: 100, unit_rate: 165, discount_amount: 0, tax_rate: 18, tax_amount: 2970, line_total: 19470 },
    { id: 'oi-2', order_id: 'ord-1', product_id: 'prd-01', quantity: 40, unit_rate: 285, discount_amount: 0, tax_rate: 18, tax_amount: 2052, line_total: 13452 },
  );

  const ord2Sub = 1180 * 30;
  const ord2Tax = Math.round(ord2Sub * 0.18);
  const ord2Tot = ord2Sub + ord2Tax;
  store.data.sales_orders.push({
    id: 'ord-2',
    order_number: 'ORD-2026-0002',
    dealer_id: 'dlr-06',
    staff_id: 'usr-stf-3',
    visit_id: null,
    order_date: yesterday,
    subtotal: ord2Sub,
    discount_total: 0,
    tax_total: ord2Tax,
    grand_total: ord2Tot,
    reference_no: 'FLT-RAJ-19',
    notes: 'Fleet commercial tubes',
    status: 'approved',
    idempotency_key: 'seed-idem-ord-2',
    submitted_at: isoNow,
    reviewed_by: 'usr-mgr-1',
    reviewed_at: isoNow,
    created_at: isoNow,
    updated_at: isoNow,
  });

  store.data.sales_order_items.push({
    id: 'oi-3',
    order_id: 'ord-2',
    product_id: 'prd-08',
    quantity: 30,
    unit_rate: 1180,
    discount_amount: 0,
    tax_rate: 18,
    tax_amount: 6372,
    line_total: 41772,
  });

  store.data.collections.push(
    { id: 'col-1', collection_number: 'COL-2026-0001', dealer_id: 'dlr-01', staff_id: 'usr-stf-1', order_id: 'ord-1', amount: 25000, collection_date: today, payment_mode: 'neft_rtgs', reference_no: 'UTR4092817263', proof_url: null, remarks: 'Part payment against previous balance', status: 'pending_verification', idempotency_key: 'seed-idem-col-1', created_at: isoNow, updated_at: isoNow },
    { id: 'col-2', collection_number: 'COL-2026-0002', dealer_id: 'dlr-06', staff_id: 'usr-stf-3', order_id: 'ord-2', amount: 41772, collection_date: yesterday, payment_mode: 'upi', reference_no: 'UPI6102938471', proof_url: null, remarks: 'Full settlement of fleet order', status: 'verified', idempotency_key: 'seed-idem-col-2', verified_by: 'usr-acc-1', verified_at: isoNow, created_at: isoNow, updated_at: isoNow },
  );

  store.data.followups.push(
    { id: 'fup-1', dealer_id: 'dlr-02', staff_id: 'usr-stf-1', visit_id: null, subject: 'Collect pending Rs 18,200 cheque', notes: 'Dealer asked to visit after 3 PM IST', due_at: `${today}T10:30:00.000Z`, status: 'open', created_by: 'usr-stf-1', created_at: isoNow, updated_at: isoNow },
    { id: 'fup-2', dealer_id: 'dlr-04', staff_id: 'usr-stf-2', visit_id: null, subject: 'Confirm tractor tube quarterly rate', notes: 'Overdue follow-up from yesterday', due_at: `${yesterday}T11:00:00.000Z`, status: 'open', created_by: 'usr-mgr-1', created_at: isoNow, updated_at: isoNow },
  );

  const monthPrefix = today.slice(0, 7);
  const periodStart = `${monthPrefix}-01`;
  const periodEnd = `${monthPrefix}-31`;
  store.data.sales_targets.push(
    { id: 'tgt-1', staff_id: 'usr-stf-1', territory_id: 'ter-amd', period_type: 'monthly', period_start: periodStart, period_end: periodEnd, target_order_value: 350000, target_order_qty: 1200, target_visits: 60, target_new_dealers: 4, created_by: 'usr-mgr-1', created_at: isoNow, updated_at: isoNow },
    { id: 'tgt-2', staff_id: 'usr-stf-2', territory_id: 'ter-meh', period_type: 'monthly', period_start: periodStart, period_end: periodEnd, target_order_value: 280000, target_order_qty: 900, target_visits: 50, target_new_dealers: 3, created_by: 'usr-mgr-1', created_at: isoNow, updated_at: isoNow },
    { id: 'tgt-3', staff_id: 'usr-stf-3', territory_id: 'ter-raj', period_type: 'monthly', period_start: periodStart, period_end: periodEnd, target_order_value: 420000, target_order_qty: 1000, target_visits: 45, target_new_dealers: 3, created_by: 'usr-mgr-1', created_at: isoNow, updated_at: isoNow },
    { id: 'tgt-4', staff_id: 'usr-stf-4', territory_id: 'ter-sur', period_type: 'monthly', period_start: periodStart, period_end: periodEnd, target_order_value: 300000, target_order_qty: 950, target_visits: 50, target_new_dealers: 3, created_by: 'usr-mgr-1', created_at: isoNow, updated_at: isoNow },
  );

  store.data.settings = {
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

  store.data.notifications.push({
    id: uuidv4(),
    user_id: 'usr-mgr-1',
    event_type: 'order_submitted',
    title: 'New Order ORD-2026-0001',
    body: 'Arjun Prajapati submitted an order for Shree Ambica Tyre House (Rs 32,922).',
    entity_type: 'sales_orders',
    entity_id: 'ord-1',
    is_read: 0,
    created_at: isoNow,
  });

  store.data.audit_logs.push({
    id: uuidv4(),
    actor_id: 'usr-owner',
    action: 'SYSTEM_SEED',
    entity_type: 'system',
    entity_id: 'seed',
    old_values_json: null,
    new_values_json: '{"status":"initialized"}',
    ip_address: '127.0.0.1',
    correlation_id: uuidv4(),
    created_at: isoNow,
  });

  store.save();
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  const store = getStore();
  seedStore(store);
  console.log('Viaz Tyres Marketing ERP JSON store seeded.');
}
