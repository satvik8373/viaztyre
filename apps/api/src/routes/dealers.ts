import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const dealerSchema = z.object({
  dealer_code: z.string().min(2).optional(),
  business_name: z.string().min(2),
  dealer_type: z.enum(['distributor', 'retailer', 'fleet', 'prospect']).default('retailer'),
  contact_name: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email().optional().nullable().or(z.literal('')),
  gstin: z.string().optional().nullable(),
  address_line: z.string().min(3),
  city: z.string().min(2),
  state: z.string().default('Gujarat'),
  pincode: z.string().optional().nullable(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  territory_id: z.string().optional().nullable(),
  assigned_staff_id: z.string().optional().nullable(),
  status: z.enum(['active', 'prospect', 'inactive', 'rejected']).optional(),
  manual_balance: z.number().default(0),
  notes: z.string().optional().nullable(),
});

export function createDealersRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res) => {
    const search = ((req.query.search as string) || '').toLowerCase();
    const territoryId = (req.query.territoryId as string) || '';
    const status = (req.query.status as string) || '';
    const dealerType = (req.query.type as string) || '';

    let rows = store.data.dealers.slice();
    if (req.user!.role === 'staff') {
      rows = rows.filter((d) => d.assigned_staff_id === req.user!.id || d.territory_id === req.user!.territory_id);
    }
    if (search) {
      rows = rows.filter(
        (d) =>
          d.business_name.toLowerCase().includes(search) ||
          d.dealer_code.toLowerCase().includes(search) ||
          d.city.toLowerCase().includes(search) ||
          d.phone.includes(search),
      );
    }
    if (territoryId) rows = rows.filter((d) => d.territory_id === territoryId);
    if (status) rows = rows.filter((d) => d.status === status);
    if (dealerType) rows = rows.filter((d) => d.dealer_type === dealerType);

    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json({
      data: rows.map((d) => ({
        ...d,
        territory_name: store.data.territories.find((t) => t.id === d.territory_id)?.name ?? null,
        assigned_staff_name: store.data.users.find((u) => u.id === d.assigned_staff_id)?.full_name ?? null,
      })),
    });
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = dealerSchema.parse(req.body);
      const duplicate = store.data.dealers.find(
        (d) => d.phone === body.phone || (body.gstin && d.gstin && d.gstin === body.gstin),
      );
      if (duplicate && !req.body.allowDuplicate) {
        throw new ApiError(409, 'DUPLICATE_DEALER', `Potential duplicate dealer found: ${duplicate.business_name} (${duplicate.dealer_code})`, duplicate);
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      const isProspect = req.user!.role === 'staff' || body.dealer_type === 'prospect';
      const status = body.status ?? (isProspect ? 'prospect' : 'active');
      const code = body.dealer_code || `DLR-${Date.now().toString().slice(-6)}`;

      const created = {
        id,
        dealer_code: code,
        ...body,
        email: body.email || null,
        gstin: body.gstin || null,
        pincode: body.pincode || null,
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        territory_id: body.territory_id ?? req.user!.territory_id ?? null,
        assigned_staff_id: body.assigned_staff_id ?? (req.user!.role === 'staff' ? req.user!.id : null),
        created_by: req.user!.id,
        status,
        notes: body.notes ?? null,
        created_at: now,
        updated_at: now,
      };
      store.data.dealers.push(created);
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'DEALER_CREATED',
        entityType: 'dealers',
        entityId: id,
        newValues: { dealer_code: code, business_name: body.business_name, status },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireAuth, (_req, res) => {
    const rows = store.data.dealers.map((d) => ({
      dealer_code: d.dealer_code,
      business_name: d.business_name,
      dealer_type: d.dealer_type,
      contact_name: d.contact_name,
      phone: d.phone,
      gstin: d.gstin,
      city: d.city,
      state: d.state,
      territory: store.data.territories.find((t) => t.id === d.territory_id)?.name ?? '',
      assigned_staff: store.data.users.find((u) => u.id === d.assigned_staff_id)?.full_name ?? '',
      status: d.status,
      manual_balance: d.manual_balance,
    }));
    const headers = ['dealer_code', 'business_name', 'dealer_type', 'contact_name', 'phone', 'gstin', 'city', 'state', 'territory', 'assigned_staff', 'status', 'manual_balance'];
    const csv = [
      headers.join(','),
      ...rows.map((r: any) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="viaz-dealers-export.csv"');
    res.send(csv);
  });

  router.post('/import', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const rows = z.array(dealerSchema).parse(req.body.rows || []);
      const now = new Date().toISOString();
      let successCount = 0;
      const errors: Array<{ row: number; message: string }> = [];

      rows.forEach((row, idx) => {
        try {
          const code = row.dealer_code || `DLR-IMP-${Date.now().toString().slice(-5)}-${idx + 1}`;
          store.data.dealers.push({
            id: uuidv4(),
            dealer_code: code,
            ...row,
            created_by: req.user!.id,
            status: row.status ?? 'active',
            manual_balance: row.manual_balance ?? 0,
            created_at: now,
            updated_at: now,
          });
          successCount++;
        } catch (e) {
          errors.push({ row: idx + 1, message: e instanceof Error ? e.message : 'Insert failed' });
        }
      });
      store.data.import_jobs.push({
        id: uuidv4(),
        job_type: 'dealers_csv',
        filename: req.body.filename || 'import.csv',
        total_rows: rows.length,
        success_rows: successCount,
        error_rows: errors.length,
        errors_json: JSON.stringify(errors),
        status: 'completed',
        created_by: req.user!.id,
        created_at: now,
      });
      store.save();
      res.json({ total: rows.length, success: successCount, errors });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const dealer = store.data.dealers.find((d) => d.id === id);
      if (!dealer) throw new ApiError(404, 'NOT_FOUND', 'Dealer not found');
      if (req.user!.role === 'staff' && dealer.assigned_staff_id !== req.user!.id && dealer.territory_id !== req.user!.territory_id) {
        throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to view this dealer');
      }
      res.json({
        data: {
          ...dealer,
          territory_name: store.data.territories.find((t) => t.id === dealer.territory_id)?.name ?? null,
          assigned_staff_name: store.data.users.find((u) => u.id === dealer.assigned_staff_id)?.full_name ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/timeline', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const staffName = (sid: string) => store.data.users.find((u) => u.id === sid)?.full_name ?? '';
    res.json({
      data: {
        visits: store.data.dealer_visits.filter((v) => v.dealer_id === id).map((v) => ({ ...v, staff_name: staffName(v.staff_id) })),
        orders: store.data.sales_orders.filter((o) => o.dealer_id === id).map((o) => ({ ...o, staff_name: staffName(o.staff_id) })),
        collections: store.data.collections.filter((c) => c.dealer_id === id).map((c) => ({ ...c, staff_name: staffName(c.staff_id) })),
        followups: store.data.followups.filter((f) => f.dealer_id === id).map((f) => ({ ...f, staff_name: staffName(f.staff_id) })),
      },
    });
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = store.data.dealers.find((d) => d.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Dealer not found');
      const body = dealerSchema.partial().parse(req.body);
      Object.assign(existing, body, { updated_at: new Date().toISOString() });
      store.save();
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'DEALER_UPDATED',
        entityType: 'dealers',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const d = store.data.dealers.find((x) => x.id === id);
    if (d) {
      const now = new Date().toISOString();
      d.status = 'active';
      if (d.dealer_type === 'prospect') d.dealer_type = 'retailer';
      d.approved_by = req.user!.id;
      d.approved_at = now;
      d.updated_at = now;
      store.save();
    }
    writeAuditLog(store, {
      actorId: req.user!.id,
      action: 'DEALER_PROSPECT_APPROVED',
      entityType: 'dealers',
      entityId: id,
      newValues: { status: 'active' },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });
    res.json({ data: d });
  });

  return router;
}
