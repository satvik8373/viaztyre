import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import type { DatabaseSync } from './db/connection.js';
import { correlationMiddleware, errorHandler } from './middleware/error.js';
import { createAuthRouter } from './routes/auth.js';
import { createStaffRouter } from './routes/staff.js';
import { createTerritoriesRouter } from './routes/territories.js';
import { createDealersRouter } from './routes/dealers.js';
import { createProductsRouter } from './routes/products.js';
import { createAttendanceRouter, createLocationsRouter } from './routes/attendance.js';
import { createToursRouter } from './routes/tours.js';
import { createVisitsRouter } from './routes/visits.js';
import { createOrdersRouter } from './routes/orders.js';
import { createCollectionsRouter } from './routes/collections.js';
import { createFollowupsRouter } from './routes/followups.js';
import { createTargetsRouter } from './routes/targets.js';
import { createReportsRouter } from './routes/reports.js';
import { createAdminRouter } from './routes/admin.js';

export function createApp(db: DatabaseSync): express.Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
  app.use(express.json({ limit: '5mb' }));
  app.use(correlationMiddleware);
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'viaz-tyres-marketing-erp-api', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1/auth', authLimiter, createAuthRouter(db));
  app.use('/api/v1/staff', createStaffRouter(db));
  app.use('/api/v1/territories', createTerritoriesRouter(db));
  app.use('/api/v1/dealers', createDealersRouter(db));
  app.use('/api/v1/products', createProductsRouter(db));
  app.use('/api/v1/attendance', createAttendanceRouter(db));
  app.use('/api/v1/locations', createLocationsRouter(db));
  app.use('/api/v1/tour-plans', createToursRouter(db));
  app.use('/api/v1/visits', createVisitsRouter(db));
  app.use('/api/v1/orders', createOrdersRouter(db));
  app.use('/api/v1/collections', createCollectionsRouter(db));
  app.use('/api/v1/followups', createFollowupsRouter(db));
  app.use('/api/v1/targets', createTargetsRouter(db));
  app.use('/api/v1/reports', createReportsRouter(db));
  app.use('/api/v1', createAdminRouter(db));

  app.use(errorHandler);
  return app;
}
