import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { getDb, initSchema, initSqlEngine } from '../src/db/connection.js';
import { seedDatabase } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

process.env.NODE_ENV = 'test';
process.env.IGNORE_WORK_WINDOW = 'true';

await initSqlEngine();
const db = getDb(':memory:');
initSchema(db);
seedDatabase(db);
const app = createApp(db);

async function request(
  server: http.Server,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: any }> {
  const addr = server.address() as { port: number };
  const res = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

test('Viaz Tyres Marketing ERP API — Core Business Logic & Security', async (t) => {
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => server.close());

  // 1. Login as Owner, Manager, Staff 1, Staff 2, Accounts
  const login = async (email: string) => {
    const res = await request(server, 'POST', '/api/v1/auth/login', { identifier: email, password: 'Viaz@2026' });
    assert.equal(res.status, 200);
    return res.body.accessToken as string;
  };

  const ownerToken = await login('owner@viaztyres.com');
  const mgrToken = await login('manager@viaztyres.com');
  const accToken = await login('accounts@viaztyres.com');
  const staff1Token = await login('arjun@viaztyres.com');
  const staff2Token = await login('bhavesh@viaztyres.com');

  await t.test('Staff isolation: Staff A cannot access Staff B visits or location history', async () => {
    const res1 = await request(server, 'GET', '/api/v1/visits?staffId=usr-stf-2', undefined, staff1Token);
    assert.equal(res1.status, 403);
    assert.equal(res1.body.error.code, 'FORBIDDEN_STAFF_SCOPE');

    const res2 = await request(server, 'GET', '/api/v1/locations/history?staffId=usr-stf-2', undefined, staff1Token);
    assert.equal(res2.status, 403);
  });

  await t.test('Attendance GPS policy: missing GPS requires exception reason & check-out stops tracking', async () => {
    // Staff 4 (darshan) is not checked in yet
    const staff4Token = await login('darshan@viaztyres.com');

    // Missing GPS without reason -> 400
    const badCheckIn = await request(server, 'POST', '/api/v1/attendance/check-in', {}, staff4Token);
    assert.equal(badCheckIn.status, 400);
    assert.equal(badCheckIn.body.error.code, 'GPS_EXCEPTION_REASON_REQUIRED');

    // Valid check-in with coords
    const goodCheckIn = await request(
      server,
      'POST',
      '/api/v1/attendance/check-in',
      { latitude: 21.2695, longitude: 72.9571, accuracy_m: 18 },
      staff4Token,
    );
    assert.equal(goodCheckIn.status, 201);

    // Ping succeeds while checked in
    const pingOk = await request(
      server,
      'POST',
      '/api/v1/locations/ping',
      { latitude: 21.27, longitude: 72.958, accuracy_m: 20, battery_pct: 80 },
      staff4Token,
    );
    assert.equal(pingOk.status, 201);

    // Check-out
    const checkOut = await request(server, 'POST', '/api/v1/attendance/check-out', {}, staff4Token);
    assert.equal(checkOut.status, 200);
    assert.equal(checkOut.body.data.status, 'checked_out');

    // Subsequent ping rejected server-side
    const pingAfterCheckout = await request(
      server,
      'POST',
      '/api/v1/locations/ping',
      { latitude: 21.271, longitude: 72.959, accuracy_m: 20 },
      staff4Token,
    );
    assert.equal(pingAfterCheckout.status, 403);
    assert.equal(pingAfterCheckout.body.error.code, 'NO_ACTIVE_ATTENDANCE');
  });

  await t.test('Multi-line order calculation, idempotency, and approval audit', async () => {
    const idemKey = 'test-order-idem-9001';
    const payload = {
      dealer_id: 'dlr-01',
      items: [
        { product_id: 'prd-01', quantity: 10, discount_amount: 50 }, // 10 * 285 = 2850 - 50 = 2800 + 18% (504) = 3304
        { product_id: 'prd-04', quantity: 20, discount_amount: 0 }, // 20 * 165 = 3300 + 18% (594) = 3894
      ],
    };

    const res1 = await request(server, 'POST', '/api/v1/orders', payload, staff1Token, { 'Idempotency-Key': idemKey });
    assert.equal(res1.status, 201);
    assert.equal(res1.body.data.subtotal, 6150);
    assert.equal(res1.body.data.discount_total, 50);
    assert.equal(res1.body.data.tax_total, 1098);
    assert.equal(res1.body.data.grand_total, 7198);

    // Retry with same idempotency key returns identical order without duplicating
    const res2 = await request(server, 'POST', '/api/v1/orders', payload, staff1Token, { 'Idempotency-Key': idemKey });
    assert.equal(res2.status, 201);
    assert.equal(res2.body.data.id, res1.body.data.id);

    // Manager approves order
    const approve = await request(server, 'POST', `/api/v1/orders/${res1.body.data.id}/approve`, {}, mgrToken);
    assert.equal(approve.status, 200);
    assert.equal(approve.body.data.status, 'approved');
  });

  await t.test('Collection verification & authorized reversal', async () => {
    const colRes = await request(
      server,
      'POST',
      '/api/v1/collections',
      {
        dealer_id: 'dlr-04',
        amount: 15000,
        payment_mode: 'upi',
        reference_no: 'UPI-TEST-881',
      },
      staff2Token,
      { 'Idempotency-Key': 'test-col-idem-1' },
    );
    assert.equal(colRes.status, 201);
    assert.equal(colRes.body.data.status, 'pending_verification');

    // Staff cannot verify own collection
    const badVerify = await request(server, 'POST', `/api/v1/collections/${colRes.body.data.id}/verify`, {}, staff2Token);
    assert.equal(badVerify.status, 403);

    // Accounts verifies
    const goodVerify = await request(server, 'POST', `/api/v1/collections/${colRes.body.data.id}/verify`, {}, accToken);
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.body.data.status, 'verified');

    // Owner reverses with reason
    const reverse = await request(
      server,
      'POST',
      `/api/v1/collections/${colRes.body.data.id}/reverse`,
      { reason: 'Duplicate entry reported by dealer' },
      ownerToken,
    );
    assert.equal(reverse.status, 200);
    assert.equal(reverse.body.data.status, 'reversed');
  });

  await t.test('Dashboard KPIs reconcile with backend data', async () => {
    const dash = await request(server, 'GET', '/api/v1/reports/dashboard', undefined, ownerToken);
    assert.equal(dash.status, 200);
    assert.ok(dash.body.data.staff_total >= 4);
    assert.ok(dash.body.data.approved_orders_value > 0);
  });
});
