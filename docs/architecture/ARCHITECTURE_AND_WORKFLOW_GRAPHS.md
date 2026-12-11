# Viaz Tyres Marketing ERP — Architecture & Workflow Graphs

This document models the 16 connected architecture, navigation, data, permission, and business workflow graphs for **Viaz Tyres Limited Marketing ERP**, reflecting the actual implementation in `apps/api`, `apps/web`, `apps/mobile`, and `database/schema.sql`.

---

## 1. Complete System Architecture Graph
```mermaid
flowchart LR
  Web["Web Admin Console (React + Vite + Tailwind + TanStack)"] -->|HTTPS /api/v1 + JWT| API["REST API (Node + Express + Zod)"]
  Mobile["Staff Mobile App (Flutter + Dio + Offline Queue)"] -->|HTTPS /api/v1 + JWT + Idempotency-Key| API
  API -->|Prepared Statements + Transactions| DB["SQLite (Dev) / PostgreSQL or MySQL 8 (Prod)"]
  API --> Audit["Append-Only Audit Log & Notifications"]
```

## 2. Frontend Component Dependency Graph
```mermaid
flowchart TD
  App["App.tsx (QueryClient + AuthProvider + BrowserRouter)"] --> AppShell["AppShell (Sidebar + Topbar + NotificationPanel)"]
  AppShell --> Pages["17 Feature Pages (W01-W17)"]
  Pages --> Shared["Shared Components (DataTable, KPIStatCard, FormDialog, DetailDrawer, ConfirmationDialog, MapPanel, ActivityTimeline)"]
  Shared --> UI["UI Primitives (Button, Input, Select, Dialog, Card)"]
  Pages --> ApiClient["api/client.ts (JWT + Auto Refresh)"]
```

## 3. Database Entity Relationship Graph
```mermaid
erDiagram
  territories ||--o{ users : assigns
  territories ||--o{ dealers : groups
  users ||--o{ users : manages
  users ||--o{ attendance : logs
  attendance ||--o{ location_pings : records
  users ||--o{ tour_plans : owns
  tour_plans ||--o{ tour_plan_items : contains
  dealers ||--o{ tour_plan_items : scheduled_in
  users ||--o{ dealer_visits : conducts
  dealers ||--o{ dealer_visits : receives
  dealers ||--o{ sales_orders : places
  sales_orders ||--o{ sales_order_items : contains
  products ||--o{ sales_order_items : ordered_in
  dealers ||--o{ collections : pays
  dealers ||--o{ followups : linked_to
  users ||--o{ sales_targets : assigned
  users ||--o{ audit_logs : performs
```

## 4. API Endpoint and Service Dependency Graph
```mermaid
flowchart LR
  Req["Incoming Request"] --> Corr["correlationMiddleware"]
  Corr --> Auth["createAuthMiddleware (JWT Verify + Active Check)"]
  Auth --> Role["requireRole / resolveScopedStaffId"]
  Role --> Route["Domain Router (/staff, /dealers, /orders, /collections, /reports...)"]
  Route --> Audit["writeAuditLog + createNotification"]
  Route --> Err["errorHandler (Consistent Envelope + Correlation ID)"]
```

## 5. Role and Permission Graph
```mermaid
flowchart TD
  Owner["Owner (*)"] --> All["Full Company Scope + Settings + Reversals + Audit"]
  Admin["Admin"] --> Ops["Staff, Dealers, Products, Tours, Orders, Reports"]
  Manager["Sales Manager"] --> Team["Team Tours, Visit Review, Order Approval, Targets, Live Map"]
  Accounts["Accounts"] --> Finance["Collections Verify/Reject/Reverse, Sales & Collection Exports"]
  Staff["Marketing Staff"] --> Own["Own Check-in, Tours, Visits, Orders, Collections, Follow-ups"]
```

## 6. Admin Navigation Graph
```mermaid
flowchart LR
  Login["W01 Login"] --> Dash["W02 Dashboard"]
  Dash --> Master["W03 Staff / W04 Territories / W05 Dealers / W06 Products"]
  Dash --> Field["W07 Tours / W08 Live Tracking / W09 Attendance / W10 Visits"]
  Dash --> Comm["W11 Orders / W12 Collections / W13 Follow-ups"]
  Dash --> Intel["W14 Targets / W15 Reports / W16 Settings / W17 Audit Log"]
```

## 7. Staff Mobile Navigation Graph
```mermaid
flowchart TD
  M01["M01 Login"] --> M02["M02 Permission Explainer"]
  M02 --> M03["M03 Home Dashboard"]
  M03 --> M04["M04 Check-in / Check-out"]
  M03 --> M05["M05 Today's Tour"]
  M05 --> M07["M07 Visit Check-in / Form"]
  M03 --> M06["M06 Dealer Search & Detail"]
  M06 --> M08["M08 New Dealer Prospect"]
  M03 --> M09["M09 Order Entry"]
  M03 --> M10["M10 Payment Collection"]
  M03 --> M11["M11 Follow-ups"]
  M03 --> M12["M12 Daily Summary"]
  M03 --> M13["M13 Profile & Sync Retry"]
```

## 8. Attendance and GPS Workflow Graph
```mermaid
flowchart TD
  A[Staff Check-In] --> B{GPS Available?}
  B -- Yes --> C[Capture Coords + Accuracy + Server Time]
  B -- No --> D[Require GPS Exception Reason]
  D --> E[Mark exception_status = pending]
  C --> F[Active Duty Session]
  E --> F
  F --> G{Within Work Window 09:00-19:30 IST?}
  G -- Yes --> H[Accept Location Pings]
  G -- No --> I[Reject Ping 403]
  F --> J[Staff Check-Out]
  J --> K[Stop Tracking + Reject Subsequent Pings 403]
```

## 9. Dealer Management Lifecycle Graph
```mermaid
flowchart TD
  A[Staff Captures Prospect] --> B{Duplicate Phone/GSTIN?}
  B -- Yes --> C[409 Duplicate Warning]
  B -- No --> D[Create with status = prospect]
  D --> E[Manager/Admin Review]
  E --> F[Approve & Assign Territory/Staff]
  F --> G[Status = active]
```

## 10. Tour Planning and Dealer Visit Workflow
```mermaid
flowchart TD
  A[Manager Creates Tour Plan] --> B[Publish & Notify Staff]
  B --> C[Staff Views Ordered Dealers]
  C --> D[Visit Check-in]
  D --> E[Record Purpose, Outcome, Notes, Next Follow-up]
  E --> F[Submit Visit -> Immutable to Staff]
  F --> G[Manager Review: Approve / Reject / Correct + Audit]
```

## 11. Order Creation and Approval Workflow
```mermaid
flowchart TD
  A[Order Draft] --> B[Validate Active Dealer + Active Products]
  B --> C[Compute Line Subtotal - Discount + GST]
  C --> D[Submit with Idempotency-Key]
  D --> E{Auto-Approve Threshold?}
  E -- Exceeds --> F[Status = submitted -> Manager Review]
  F -- Approve --> G[Status = approved -> Targets & Reports]
  F -- Reject --> H[Status = rejected + Mandatory Reason]
```

## 12. Collection Verification Workflow
```mermaid
flowchart TD
  A[Staff Submits Collection + Idempotency-Key] --> B[Status = pending_verification]
  B --> C[Accounts/Admin Review]
  C -- Verify --> D[Status = verified -> Verified KPI]
  C -- Reject --> E[Status = rejected + Reason]
  D -- If Error --> F[Authorized Reversal + Reason + Audit]
```

## 13. Follow-up Lifecycle Graph
```mermaid
flowchart TD
  A[Created from Visit or Admin] --> B[Status = open + due_at UTC]
  B --> C[Displayed in IST: Due Today / Overdue / Upcoming]
  C --> D{Action}
  D -- Complete --> E[Status = completed + History]
  D -- Reassign --> F[Update Staff/Due Date + History + Audit]
```

## 14. Reporting and Analytics Data Flow
```mermaid
flowchart LR
  Src["attendance, dealer_visits, sales_orders (approved), collections (verified), sales_targets"] --> Q["Shared Filtered Queries (/reports/dashboard, /daily, /sales)"]
  Q --> UI["Owner Dashboard & Reports UI"]
  Q --> CSV["CSV Exports (/reports/export)"]
```

## 15. Offline Synchronization Workflow
```mermaid
flowchart TD
  A[Mobile Action] --> B{Online?}
  B -- Yes --> C[POST with Idempotency-Key]
  B -- No --> D[Persist to Local Queue with UUID Key]
  D --> E[Connectivity Restored -> Flush Queue]
  E --> C
  C --> F{Key Seen Before?}
  F -- Yes --> G[Return Cached Original Response]
  F -- No --> H[Persist Transactionally + Save Key]
```

## 16. Notification Event Flow
```mermaid
flowchart LR
  Events["tour_assigned | order_submitted | order_approved/rejected | collection_verified/rejected | gps_exception"] --> Store["notifications table"]
  Store --> Poll["Topbar NotificationPanel (30s poll) & Mobile"]
```
