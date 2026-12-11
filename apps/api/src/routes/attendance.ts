import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createAttendanceRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/today', requireAuth, (req: AuthedRequest, res) => {
    const today = getIstDateString();
    const record = db
      .prepare(`SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ? ORDER BY created_at DESC LIMIT 1`)
      .get(req.user!.id, today);
    res.json({ data: record ?? null });
  });

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const exceptionStatus = (req.query.exceptionStatus as string) || '';

      let sql = `
        SELECT a.*, u.full_name AS staff_name, u.employee_code, t.name AS territory_name
        FROM attendance a
        JOIN users u ON a.user_id = u.id
        LEFT JOIN territories t ON u.territory_id = t.id
        WHERE 1=1
      `;
      const params: string[] = [];

      if (date) {
        sql += ` AND a.attendance_date = ?`;
        params.push(date);
      }
      if (staffId) {
        sql += ` AND a.user_id = ?`;
        params.push(staffId);
      }
      if (exceptionStatus) {
        sql += ` AND a.exception_status = ?`;
        params.push(exceptionStatus);
      }

      sql += ` ORDER BY a.attendance_date DESC, a.check_in_at DESC LIMIT 200`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/check-in', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = checkInSchema.parse(req.body);
      const today = getIstDateString();

      const active = db
        .prepare(`SELECT id FROM attendance WHERE user_id = ? AND attendance_date = ? AND status = 'checked_in'`)
        .get(req.user!.id, today);
      if (active) {
        throw new ApiError(409, 'ALREADY_CHECKED_IN', 'You already have an active check-in session for today');
      }

      const lowAccThreshold = getSetting<number>(db, 'gps_low_accuracy_threshold_m', 100);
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

      db.prepare(
        `INSERT INTO attendance (id, user_id, attendance_date, check_in_at, check_in_device_at, check_in_lat, check_in_lng, check_in_accuracy_m, check_in_selfie_url, gps_exception_reason, exception_status, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'checked_in', ?, ?)`,
      ).run(
        id,
        req.user!.id,
        today,
        now,
        body.device_recorded_at ?? now,
        body.latitude ?? null,
        body.longitude ?? null,
        body.accuracy_m ?? null,
        body.selfie_url ?? null,
        body.gps_exception_reason ?? (isLowAcc ? `Low GPS accuracy (${body.accuracy_m}m)` : null),
        exceptionStatus,
        now,
        now,
      );

      if (exceptionStatus === 'pending' && req.user!.manager_id) {
        createNotification(
          db,
          req.user!.manager_id,
          'gps_exception',
          'GPS Check-in Exception',
          `${req.user!.full_name} checked in with a GPS exception: ${body.gps_exception_reason || 'Low accuracy'}.`,
          'attendance',
          id,
        );
      }

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'ATTENDANCE_CHECK_IN',
        entityType: 'attendance',
        entityId: id,
        newValues: { attendance_date: today, exceptionStatus, hasCoords },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/check-out', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = checkInSchema.partial().parse(req.body ?? {});
      const today = getIstDateString();
      const active = db
        .prepare(`SELECT * FROM attendance WHERE user_id = ? AND attendance_date = ? AND status = 'checked_in'`)
        .get(req.user!.id, today) as { id: string; check_in_at: string } | undefined;

      if (!active) {
        throw new ApiError(400, 'NOT_CHECKED_IN', 'No active check-in session found for today');
      }

      const nowDate = new Date();
      const now = nowDate.toISOString();
      const workingMinutes = Math.max(0, Math.round((nowDate.getTime() - new Date(active.check_in_at).getTime()) / 60000));

      db.prepare(
        `UPDATE attendance SET
          check_out_at = ?,
          check_out_device_at = ?,
          check_out_lat = ?,
          check_out_lng = ?,
          check_out_accuracy_m = ?,
          working_minutes = ?,
          status = 'checked_out',
          updated_at = ?
         WHERE id = ?`,
      ).run(
        now,
        body.device_recorded_at ?? now,
        body.latitude ?? null,
        body.longitude ?? null,
        body.accuracy_m ?? null,
        workingMinutes,
        now,
        active.id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'ATTENDANCE_CHECK_OUT',
        entityType: 'attendance',
        entityId: active.id,
        newValues: { working_minutes: workingMinutes },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(active.id) });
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

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE attendance SET exception_status = ?, exception_reviewed_by = ?, exception_reviewed_at = ?, exception_review_notes = ?, updated_at = ? WHERE id = ?`,
      ).run(decision, req.user!.id, now, notes ?? null, now, id);

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: `ATTENDANCE_EXCEPTION_${decision.toUpperCase()}`,
        entityType: 'attendance',
        entityId: id,
        newValues: { decision, notes },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM attendance WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createLocationsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.post('/ping', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = pingSchema.parse(req.body);
      const today = getIstDateString();

      // Must have active attendance session
      const active = db
        .prepare(`SELECT id FROM attendance WHERE user_id = ? AND attendance_date = ? AND status = 'checked_in'`)
        .get(req.user!.id, today) as { id: string } | undefined;
      if (!active) {
        throw new ApiError(403, 'NO_ACTIVE_ATTENDANCE', 'Location pings are rejected after check-out or without active attendance');
      }

      // Must be within configured work window (unless bypassed in test env)
      const startWin = getSetting<string>(db, 'work_window_start', '09:00');
      const endWin = getSetting<string>(db, 'work_window_end', '19:30');
      if (process.env.IGNORE_WORK_WINDOW !== 'true' && !isWithinWorkWindow(startWin, endWin)) {
        throw new ApiError(403, 'OUTSIDE_WORK_WINDOW', `Location tracking is disabled outside configured work hours (${startWin}–${endWin} IST)`);
      }

      const lowAccThreshold = getSetting<number>(db, 'gps_low_accuracy_threshold_m', 100);
      const isLowAccuracy = body.accuracy_m != null && body.accuracy_m > lowAccThreshold ? 1 : 0;
      const now = new Date().toISOString();
      const id = uuidv4();

      db.prepare(
        `INSERT INTO location_pings (id, user_id, attendance_id, latitude, longitude, accuracy_m, speed_mps, battery_pct, is_low_accuracy, is_mock_flagged, recorded_at, received_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        req.user!.id,
        active.id,
        body.latitude,
        body.longitude,
        body.accuracy_m ?? null,
        body.speed_mps ?? null,
        body.battery_pct ?? null,
        isLowAccuracy,
        body.is_mock_flagged ? 1 : 0,
        body.recorded_at ?? now,
        now,
      );

      res.status(201).json({ data: { id, received_at: now, is_low_accuracy: Boolean(isLowAccuracy) } });
    } catch (err) {
      next(err);
    }
  });

  router.get('/live', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res) => {
    const today = getIstDateString();
    const staleMinutes = getSetting<number>(db, 'gps_stale_threshold_minutes', 15);
    const territoryId = (req.query.territoryId as string) || '';

    let sql = `
      SELECT u.id AS user_id, u.employee_code, u.full_name, u.phone, t.name AS territory_name,
             a.id AS attendance_id, a.status AS attendance_status, a.check_in_at, a.check_out_at,
             p.latitude, p.longitude, p.accuracy_m, p.battery_pct, p.is_low_accuracy, p.is_mock_flagged,
             p.recorded_at AS last_ping_at
      FROM users u
      LEFT JOIN territories t ON u.territory_id = t.id
      LEFT JOIN attendance a ON a.user_id = u.id AND a.attendance_date = ?
      LEFT JOIN location_pings p ON p.id = (
        SELECT lp.id FROM location_pings lp WHERE lp.user_id = u.id AND lp.attendance_id = a.id ORDER BY lp.recorded_at DESC LIMIT 1
      )
      WHERE u.role = 'staff' AND u.is_active = 1
    `;
    const params: string[] = [today];
    if (territoryId) {
      sql += ` AND u.territory_id = ?`;
      params.push(territoryId);
    }
    sql += ` ORDER BY u.full_name ASC`;

    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const nowMs = Date.now();
    const enriched = rows.map((r) => {
      const lastPingMs = r.last_ping_at ? new Date(r.last_ping_at as string).getTime() : null;
      const ageMinutes = lastPingMs ? Math.round((nowMs - lastPingMs) / 60000) : null;
      return {
        ...r,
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

      const pings = db
        .prepare(
          `SELECT lp.* FROM location_pings lp
           JOIN attendance a ON lp.attendance_id = a.id
           WHERE lp.user_id = ? AND a.attendance_date = ?
           ORDER BY lp.recorded_at ASC`,
        )
        .all(staffId, date);

      res.json({ data: pings });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
