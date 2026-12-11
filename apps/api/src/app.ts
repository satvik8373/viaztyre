import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import type { JsonStore } from './db/store.js';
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

export function createApp(store: JsonStore): express.Express {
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
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'viaz-tyres-marketing-erp-api', storage: 'local-json', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1/auth', authLimiter, createAuthRouter(store));
  app.use('/api/v1/staff', createStaffRouter(store));
  app.use('/api/v1/territories', createTerritoriesRouter(store));
  app.use('/api/v1/dealers', createDealersRouter(store));
  app.use('/api/v1/products', createProductsRouter(store));
  app.use('/api/v1/attendance', createAttendanceRouter(store));
  app.use('/api/v1/locations', createLocationsRouter(store));
  app.use('/api/v1/tour-plans', createToursRouter(store));
  app.use('/api/v1/visits', createVisitsRouter(store));
  app.use('/api/v1/orders', createOrdersRouter(store));
  app.use('/api/v1/collections', createCollectionsRouter(store));
  app.use('/api/v1/followups', createFollowupsRouter(store));
  app.use('/api/v1/targets', createTargetsRouter(store));
  app.use('/api/v1/reports', createReportsRouter(store));
  app.use('/api/v1', createAdminRouter(store));

  app.use(errorHandler);
  return app;
}
