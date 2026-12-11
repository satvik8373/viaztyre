import * as React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/app/providers/AuthProvider';
import { AppShell } from '@/components/shared/AppShell';
import { LoginPage } from '@/features/authentication/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { StaffPage } from '@/features/staff/StaffPage';
import { TerritoriesPage } from '@/features/territories/TerritoriesPage';
import { DealersPage } from '@/features/dealers/DealersPage';
import { ProductsPage } from '@/features/products/ProductsPage';
import { ToursPage } from '@/features/tours/ToursPage';
import { TrackingPage } from '@/features/tracking/TrackingPage';
import { AttendancePage } from '@/features/attendance/AttendancePage';
import { VisitsPage } from '@/features/visits/VisitsPage';
import { OrdersPage } from '@/features/orders/OrdersPage';
import { CollectionsPage } from '@/features/collections/CollectionsPage';
import { FollowupsPage } from '@/features/followups/FollowupsPage';
import { TargetsPage } from '@/features/targets/TargetsPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AuditPage } from '@/features/audit/AuditPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15000,
    },
  },
});

function ProtectedRoutes() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/staff" element={<StaffPage />} />
        <Route path="/territories" element={<TerritoriesPage />} />
        <Route path="/dealers" element={<DealersPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/tours" element={<ToursPage />} />
        <Route path="/tracking" element={<TrackingPage />} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/visits" element={<VisitsPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/followups" element={<FollowupsPage />} />
        <Route path="/targets" element={<TargetsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/*" element={<ProtectedRoutes />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
