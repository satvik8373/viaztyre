import * as React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Map,
  Store,
  Package,
  CalendarDays,
  Navigation,
  Clock,
  ClipboardCheck,
  ShoppingCart,
  IndianRupee,
  BellRing,
  Target,
  BarChart3,
  Settings,
  ShieldCheck,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, type UserRole } from '@/api/client';
import { useAuth } from '@/app/providers/AuthProvider';
import { NotificationPanel } from './IdentityAndGuards';
import { OfflineSyncIndicator, CountBadge } from './StatusBadge';
import { cn, getTodayIst } from '@/utils/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles: UserRole[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'accounts', 'staff'] },
    ],
  },
  {
    title: 'Master Data',
    items: [
      { to: '/staff', label: 'Staff & Roles', icon: <Users className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager'] },
      { to: '/territories', label: 'Territories', icon: <Map className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager'] },
      { to: '/dealers', label: 'Dealers CRM', icon: <Store className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
      { to: '/products', label: 'Product Catalogue', icon: <Package className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
    ],
  },
  {
    title: 'Field Operations',
    items: [
      { to: '/tours', label: 'Tour Planning', icon: <CalendarDays className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
      { to: '/tracking', label: 'Live Tracking', icon: <Navigation className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager'] },
      { to: '/attendance', label: 'Attendance', icon: <Clock className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
      { to: '/visits', label: 'Dealer Visits', icon: <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
    ],
  },
  {
    title: 'Commercial',
    items: [
      { to: '/orders', label: 'Orders', icon: <ShoppingCart className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'accounts', 'staff'] },
      { to: '/collections', label: 'Collections', icon: <IndianRupee className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'accounts', 'staff'] },
      { to: '/followups', label: 'Follow-ups', icon: <BellRing className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
    ],
  },
  {
    title: 'Intelligence & Admin',
    items: [
      { to: '/targets', label: 'Targets', icon: <Target className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'staff'] },
      { to: '/reports', label: 'Reports & Exports', icon: <BarChart3 className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin', 'manager', 'accounts'] },
      { to: '/settings', label: 'Settings', icon: <Settings className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin'] },
      { to: '/audit', label: 'Audit Log', icon: <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />, roles: ['owner', 'admin'] },
    ],
  },
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const role = user?.role ?? 'staff';
  const [collapsed, setCollapsed] = React.useState(false);

  const { data: dashCounts } = useQuery({
    queryKey: ['sidebar-counts'],
    queryFn: () => apiFetch<{ data: { pending_orders_count?: number; pending_collections_count?: number; followups_overdue?: number } }>(`/reports/dashboard?date=${getTodayIst()}`),
    refetchInterval: 60000,
  });

  const badgeByRoute: Record<string, number> = {
    '/orders': dashCounts?.data?.pending_orders_count ?? 0,
    '/collections': dashCounts?.data?.pending_collections_count ?? 0,
    '/followups': dashCounts?.data?.followups_overdue ?? 0,
  };

  const activeGroupTitle = React.useMemo(() => {
    for (const g of NAV_GROUPS) {
      if (g.items.some((it) => (it.to === '/' ? location.pathname === '/' : location.pathname.startsWith(it.to)))) {
        return g.title;
      }
    }
    return 'Overview';
  }, [location.pathname]);

  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({
    Overview: true,
    'Master Data': true,
    'Field Operations': true,
    Commercial: true,
    'Intelligence & Admin': false,
  });

  React.useEffect(() => {
    setOpenGroups((prev) => ({ ...prev, [activeGroupTitle]: true }));
  }, [activeGroupTitle]);

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const initials = (user?.full_name || 'VT')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const navContent = (
    <div className="flex h-full flex-col border-r border-[#E2E8F0] bg-white text-[#202832]">
      <div className="flex h-[64px] shrink-0 items-center justify-between border-b border-[#E2E8F0] bg-[#141A21] px-4">
        {!collapsed && (
          <img
            src="/viaz-logo.png"
            alt="Viaz Tyres Limited"
            className="h-8 w-auto max-w-[132px] object-contain"
          />
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
        <button onClick={onClose} className="rounded-lg p-1.5 text-white/75 hover:bg-white/10 lg:hidden" aria-label="Close menu">
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <nav className="flex-1 space-y-3.5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => role === 'owner' || item.roles.includes(role));
          if (!visibleItems.length) return null;
          const isOverview = group.title === 'Overview';
          const isOpen = collapsed || isOverview || Boolean(openGroups[group.title]);

          return (
            <div key={group.title}>
              {!collapsed && !isOverview && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  className="mb-1.5 flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#94A3B8] transition-colors hover:text-[#202832]"
                >
                  <span>{group.title}</span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                </button>
              )}
              {isOpen && (
                <div
                  className={cn(
                    'space-y-1',
                    !collapsed && !isOverview && 'ml-2 border-l border-[#E2E8F0] pl-2',
                  )}
                >
                  {visibleItems.map((item) => {
                    const count = badgeByRoute[item.to] ?? 0;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onClose}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors',
                            collapsed && 'justify-center px-2',
                            isActive
                              ? 'bg-[#FF6900] text-white shadow-[0_2px_6px_rgba(255,105,0,0.28)]'
                              : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#202832]',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span className="flex min-w-0 items-center gap-3">
                              <span className={cn(isActive ? 'text-white' : 'text-[#64748B]')}>{item.icon}</span>
                              {!collapsed && <span className="truncate">{item.label}</span>}
                            </span>
                            {!collapsed && count > 0 && (
                              <CountBadge
                                count={count}
                                tone={isActive ? 'neutral' : item.to === '/followups' ? 'danger' : 'orange'}
                              />
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className={cn('flex items-center gap-2.5', collapsed && 'justify-center')}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#202832] text-xs font-bold text-white">
            {initials}
          </div>
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#202832]">{user?.full_name || 'Viaz User'}</p>
                <p className="truncate text-[11px] capitalize text-[#68717D]">{user?.role || 'staff'} • Ahmedabad</p>
              </div>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                className="rounded-lg p-1.5 text-[#68717D] transition-colors hover:bg-[#E2E8F0] hover:text-[#DC2626]"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 transition-all duration-200 lg:block',
          collapsed ? 'w-[76px]' : 'w-[256px]',
        )}
      >
        {navContent}
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#202832]/70" onClick={onClose} />
          <aside className="relative z-10 w-[264px] shadow-2xl">{navContent}</aside>
        </div>
      )}
    </>
  );
}

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const qc = useQueryClient();
  const { data: notifRes } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; title: string; body: string; is_read: number; created_at: string }> }>('/notifications'),
    refetchInterval: 30000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white pt-[env(safe-area-inset-top)]">
      <div className="flex h-[56px] items-center justify-between px-3 sm:px-4 lg:px-6">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenMenu}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#202832] hover:bg-[#F8FAFC] lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" strokeWidth={1.75} />
          </button>
          <div className="flex items-center rounded-lg bg-[#141A21] px-2.5 py-1 lg:hidden">
            <img src="/viaz-logo.png" alt="Viaz Tyres" className="h-5 w-auto object-contain" />
          </div>
          <span className="hidden text-xs font-medium text-[#68717D] lg:inline">
            Viaz Tyres Limited • Field &amp; Commercial Operations (IST)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <OfflineSyncIndicator online={navigator.onLine} />
          <NotificationPanel
            notifications={notifRes?.data ?? []}
            onMarkRead={(id) => markRead.mutate(id)}
          />
        </div>
      </div>
    </header>
  );
}

export function Breadcrumbs({ items }: { items: Array<{ label: string; to?: string }> }) {
  return (
    <div className="mb-1 flex items-center gap-1 text-xs text-[#68717D]">
      {items.map((item, idx) => (
        <React.Fragment key={item.label}>
          {idx > 0 && <ChevronRight className="h-3 w-3" />}
          {item.to ? (
            <NavLink to={item.to} className="hover:text-[#F47721]">
              {item.label}
            </NavLink>
          ) : (
            <span className="font-medium text-[#202832]">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
}: {
  title: string;
  description?: string;
  breadcrumbs?: Array<{ label: string; to?: string }>;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div>
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
        <h1 className="text-xl font-bold text-[#202832] sm:text-2xl">{title}</h1>
        {description && <p className="mt-0.5 text-xs text-[#68717D]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function MobileBottomNav({ onOpenMenu }: { onOpenMenu: () => void }) {
  const itemClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex min-h-[48px] min-w-[60px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors active:scale-95',
      isActive ? 'bg-[#FFF3EA] text-[#FF6900]' : 'text-[#64748B] hover:text-[#202832]',
    );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(16,24,40,0.05)] lg:hidden"
    >
      <div className="flex h-16 items-center justify-around px-2">
        <NavLink to="/" end className={itemClass}>
          <LayoutDashboard className="h-[18px] w-[18px]" strokeWidth={1.85} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/dealers" className={itemClass}>
          <Store className="h-[18px] w-[18px]" strokeWidth={1.85} />
          <span>Dealers</span>
        </NavLink>
        <NavLink to="/orders" className={itemClass}>
          <ShoppingCart className="h-[18px] w-[18px]" strokeWidth={1.85} />
          <span>Orders</span>
        </NavLink>
        <NavLink to="/collections" className={itemClass}>
          <IndianRupee className="h-[18px] w-[18px]" strokeWidth={1.85} />
          <span>Collect</span>
        </NavLink>
        <button
          type="button"
          onClick={onOpenMenu}
          className="flex min-h-[48px] min-w-[60px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold text-[#64748B] transition-colors hover:text-[#202832] active:scale-95"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.85} />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const location = useLocation();

  React.useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-[#F5F6F7]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setSidebarOpen(true)} />
        <main className="flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:p-6 lg:pb-6">{children}</main>
      </div>
      <MobileBottomNav onOpenMenu={() => setSidebarOpen(true)} />
    </div>
  );
}
