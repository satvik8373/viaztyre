# Viaz Tyres Marketing ERP — Deployment & Production Readiness Checklist

## 1. Environment Configuration
1. Copy `config/.env.example` to `apps/api/.env`.
2. Set strong 64-character secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
3. Configure `CORS_ORIGIN` to your production Web Admin domain (HTTPS only).
4. Set `APP_TIMEZONE=Asia/Kolkata`.
5. Configure `GOOGLE_MAPS_API_KEY` (restricted by domain/package), `FCM_SERVER_KEY`, and SMTP credentials if email/push is enabled.

## 2. Database & Migrations
- Relational DDL is provided in `database/schema.sql`.
- Development uses built-in Node `node:sqlite` (`apps/api/data/viaz_erp.db`).
- Run `pnpm --filter @viaz/api seed` to initialize schema and Viaz Tyres Limited Gujarat seed data.
- For production MySQL 8 / PostgreSQL, apply `database/schema.sql` (adapting `AUTOINCREMENT`/`TEXT` types as needed) and enable daily encrypted automated backups + restore drills.

## 3. Running Locally
- **Backend API**: `pnpm dev:api` (runs on `http://localhost:4000/api/v1`)
- **Web Admin Console**: `pnpm dev:web` (runs on `http://localhost:5173`, proxies `/api` to `:4000`)
- **Flutter Mobile App**: `cd apps/mobile && flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000/api/v1`

## 4. Production Readiness Checklist
- [x] Role-based & object-level authorization enforced server-side (staff isolation verified by automated tests).
- [x] Idempotency keys enforced on order and collection submissions.
- [x] Location pings rejected outside active attendance or after check-out.
- [x] Missing GPS requires exception reason (no fabricated coordinates).
- [x] Append-only audit logs for sensitive approvals, rejections, reversals, role changes, and settings.
- [x] All timestamps stored in UTC and rendered in `Asia/Kolkata`.
- [ ] Owner sign-off on official logo, GST tax-inclusive vs tax-exclusive rounding policy, and hosting/SSL setup.
