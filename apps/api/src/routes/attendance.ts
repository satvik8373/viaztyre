import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { createNotification, getSetting, writeAuditLog } from '../utils/audit.js';
import { getIstDateString, isWithinWorkWindow } from '../utils/time.js';

const checkInSchema = z.object({
  device_recorded_at: z.string().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  accuracy_m: z.number().nullable().optional(),
  selfie_url: z.string().nullable().optional(),
  gps_exception_reason: z.string().optional(),
});

const pingSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  accuracy_m: z.number().optional().nullable(),
  speed_mps: z.number().optional().nullable(),
  battery_pct: z.number().int().min(0).max(100).optional().nullable(),
  is_mock_flagged: z.boolean().default(false),
  recorded_at: z.string().optional(),
});

export function createAttendanceRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/today', requireAuth, (req: AuthedRequest, res) => {
    const today = getIstDateString();
    const record = store.data.attendance
      .filter((a) => a.user_id === req.user!.id && a.attendance_date === today)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    res.json({ data: record ?? null });
  });

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const exceptionStatus = (req.query.exceptionStatus as string) || '';

      let rows = store.data.attendance.slice();
      if (date) rows = rows.filter((a) => a.attendance_date === date);
      if (staffId) rows = rows.filter((a) => a.user_id === staffId);
      if (exceptionStatus) rows = rows.filter((a) => a.exception_status === exceptionStatus);

      rows.sort((a, b) => b.attendance_date.localeCompare(a.attendance_date) || b.check_in_at.localeCompare(a.check_in_at));
      res.json({
        data: rows.slice(0, 200).map((a) => {
          const u = store.data.users.find((x) => x.id === a.user_id);
          const t = u?.territory_id ? store.data.territories.find((x) => x.id === u.territory_id) : null;
          return { ...a, staff_name: u?.full_name ?? '', employee_code: u?.employee_code ?? '', territory_name: t?.name ?? null };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/check-in', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = checkInSchema.parse(req.body);
      const today = getIstDateString();

      const active = store.data.attendance.find(
        (a) => a.user_id === req.user!.id && a.attendance_date === today && a.status === 'checked_in',
      );
      if (active) {
        throw new ApiError(409, 'ALREADY_CHECKED_IN', 'You already have an active check-in session for today');
      }

      const lowAccThreshold = getSetting<number>(store, 'gps_low_accuracy_threshold_m', 100);
      const hasCoords = body.latitude != null && body.longitude != null;
      const isLowAcc = hasCoords && body.accuracy_m != null && body.accuracy_m > lowAccThreshold;

      if (!hasCoords && !body.gps_exception_reason) {
        throw new ApiError(
          400,
          'GPS_EXCEPTION_REASON_REQUIRED',
          'GPS coordinates unavailable. Please provide a GPS exception reason instead of fabricating coordinates.',
        );
      }

      const exceptionStatus = !hasCoords || isLowAcc ? 'pending' : 'none';
      const id = uuidv4();
      const now = new Date().toISOString();

      const created = {
        id,
        user_id: req.user!.id,
        attendance_date: today,
        check_in_at: now,
        check_in_device_at: body.device_recorded_at ?? now,
        check_in_lat: body.latitude ?? null,
        check_in_lng: body.longitude ?? null,
        check_in_accuracy_m: body.accuracy_m ?? null,
        check_in_selfie_url: body.selfie_url ?? null,
        check_out_at: null,
        working_minutes: 0,
        gps_exception_reason: body.gps_exception_reason ?? (isLowAcc ? `Low GPS accuracy (${body.accuracy_m}m)` : null),
        exception_status: exceptionStatus,
        status: 'checked_in',
        created_at: now,
        updated_at: now,
      };
      store.data.attendance.push(created);
      store.save();

      if (exceptionStatus === 'pending' && req.user!.manager_id) {
        createNotification(
          store,
          req.user!.manager_id,
          'gps_exception',
          'GPS Check-in Exception',
          `${req.user!.full_name} checked in with a GPS exception: ${body.gps_exception_reason || 'Low accuracy'}.`,
          'attendance',
          id,
        );
      }

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ATTENDANCE_CHECK_IN',
        entityType: 'attendance',
        entityId: id,
        newValues: { attendance_date: today, exceptionStatus, hasCoords },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.post('/check-out', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = checkInSchema.partial().parse(req.body ?? {});
      const today = getIstDateString();
      const active = store.data.attendance.find(
        (a) => a.user_id === req.user!.id && a.attendance_date === today && a.status === 'checked_in',
      );
      if (!active) {
        throw new ApiError(400, 'NOT_CHECKED_IN', 'No active check-in session found for today');
      }

      const nowDate = new Date();
      const now = nowDate.toISOString();
      const workingMinutes = Math.max(0, Math.round((nowDate.getTime() - new Date(active.check_in_at).getTime()) / 60000));

      Object.assign(active, {
        check_out_at: now,
        check_out_device_at: body.device_recorded_at ?? now,
        check_out_lat: body.latitude ?? null,
        check_out_lng: body.longitude ?? null,
        check_out_accuracy_m: body.accuracy_m ?? null,
        working_minutes: workingMinutes,
        status: 'checked_out',
        updated_at: now,
      });
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ATTENDANCE_CHECK_OUT',
        entityType: 'attendance',
        entityId: active.id,
        newValues: { working_minutes: workingMinutes },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: active });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/exception-review', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { decision, notes } = z
        .object({ decision: z.enum(['approved', 'rejected']), notes: z.string().optional() })
        .parse(req.body);
      const att = store.data.attendance.find((a) => a.id === id);
      if (att) {
        const now = new Date().toISOString();
        att.exception_status = decision;
        att.exception_reviewed_by = req.user!.id;
        att.exception_reviewed_at = now;
        att.exception_review_notes = notes ?? null;
        att.updated_at = now;
        store.save();
      }
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: `ATTENDANCE_EXCEPTION_${decision.toUpperCase()}`,
        entityType: 'attendance',
        entityId: id,
        newValues: { decision, notes },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: att });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createLocationsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.post('/ping', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = pingSchema.parse(req.body);
      const today = getIstDateString();
      const active = store.data.attendance.find(
        (a) => a.user_id === req.user!.id && a.attendance_date === today && a.status === 'checked_in',
      );
      if (!active) {
        throw new ApiError(403, 'NO_ACTIVE_ATTENDANCE', 'Location pings are rejected after check-out or without active attendance');
      }

      const startWin = getSetting<string>(store, 'work_window_start', '09:00');
      const endWin = getSetting<string>(store, 'work_window_end', '19:30');
      if (process.env.IGNORE_WORK_WINDOW !== 'true' && !isWithinWorkWindow(startWin, endWin)) {
        throw new ApiError(403, 'OUTSIDE_WORK_WINDOW', `Location tracking is disabled outside configured work hours (${startWin}–${endWin} IST)`);
      }

      const lowAccThreshold = getSetting<number>(store, 'gps_low_accuracy_threshold_m', 100);
      const isLowAccuracy = body.accuracy_m != null && body.accuracy_m > lowAccThreshold ? 1 : 0;
      const now = new Date().toISOString();
      const id = uuidv4();

      store.data.location_pings.push({
        id,
        user_id: req.user!.id,
        attendance_id: active.id,
        latitude: body.latitude,
        longitude: body.longitude,
        accuracy_m: body.accuracy_m ?? null,
        speed_mps: body.speed_mps ?? null,
        battery_pct: body.battery_pct ?? null,
        is_low_accuracy: isLowAccuracy,
        is_mock_flagged: body.is_mock_flagged ? 1 : 0,
        recorded_at: body.recorded_at ?? now,
        received_at: now,
      });
      store.save();

      res.status(201).json({ data: { id, received_at: now, is_low_accuracy: Boolean(isLowAccuracy) } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/live', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res) => {
    const today = getIstDateString();
    const staleMinutes = getSetting<number>(store, 'gps_stale_threshold_minutes', 15);
    const territoryId = (req.query.territoryId as string) || '';

    let staff = store.data.users.filter((u) => u.role === 'staff' && u.is_active === 1);
    if (territoryId) staff = staff.filter((u) => u.territory_id === territoryId);
    staff.sort((a, b) => a.full_name.localeCompare(b.full_name));

    const nowMs = Date.now();
    const enriched = staff.map((u) => {
      const t = u.territory_id ? store.data.territories.find((x) => x.id === u.territory_id) : null;
      const att = store.data.attendance.find((a) => a.user_id === u.id && a.attendance_date === today);
      const pings = att
        ? store.data.location_pings
            .filter((p) => p.user_id === u.id && p.attendance_id === att.id)
            .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
        : [];
      const latest = pings[0];
      const lastPingMs = latest?.recorded_at ? new Date(latest.recorded_at).getTime() : null;
      const ageMinutes = lastPingMs ? Math.round((nowMs - lastPingMs) / 60000) : null;

      return {
        user_id: u.id,
        employee_code: u.employee_code,
        full_name: u.full_name,
        phone: u.phone,
        territory_name: t?.name ?? null,
        attendance_id: att?.id ?? null,
        attendance_status: att?.status ?? null,
        check_in_at: att?.check_in_at ?? null,
        check_out_at: att?.check_out_at ?? null,
        latitude: latest?.latitude ?? null,
        longitude: latest?.longitude ?? null,
        accuracy_m: latest?.accuracy_m ?? null,
        battery_pct: latest?.battery_pct ?? null,
        is_low_accuracy: latest?.is_low_accuracy ?? 0,
        is_mock_flagged: latest?.is_mock_flagged ?? 0,
        last_ping_at: latest?.recorded_at ?? null,
        last_ping_age_minutes: ageMinutes,
        is_stale: ageMinutes !== null ? ageMinutes > staleMinutes : true,
      };
    });

    res.json({ data: enriched });
  });

  router.get('/history', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const date = (req.query.date as string) || getIstDateString();
      if (!staffId) {
        throw new ApiError(400, 'STAFF_ID_REQUIRED', 'staffId query parameter is required');
      }
      const attIds = new Set(
        store.data.attendance.filter((a) => a.user_id === staffId && a.attendance_date === date).map((a) => a.id),
      );
      const pings = store.data.location_pings
        .filter((p) => p.user_id === staffId && attIds.has(p.attendance_id))
        .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
      res.json({ data: pings });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
