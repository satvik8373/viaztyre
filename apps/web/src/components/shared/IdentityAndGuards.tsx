import * as React from 'react';
import { Bell, LogOut, MapPin, ShieldAlert, Clock } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { type UserRole } from '@/api/client';
import { formatIstDateTime } from '@/utils/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { LiveIndicator } from './StatusBadge';

export function UserAvatar({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#FDBA74] bg-[#FFF7ED] text-xs font-bold text-[#C2530A]">
      {initials || 'VT'}
    </div>
  );
}

export function UserProfileMenu() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="flex items-center gap-3">
      <UserAvatar name={user.full_name} />
      <div className="hidden text-left sm:block">
        <p className="text-xs font-semibold text-[#202832]">{user.full_name}</p>
        <p className="text-[11px] capitalize text-[#68717D]">{user.role}</p>
      </div>
      <button
        onClick={logout}
        title="Sign out"
        className="rounded-md p-1.5 text-[#68717D] hover:bg-[#F5F6F7] hover:text-[#B91C1C]"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

export function NotificationPanel({
  notifications,
  onMarkRead,
}: {
  notifications: Array<{ id: string; title: string; body: string; is_read: number; created_at: string }>;
  onMarkRead: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const unread = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-md p-2 text-[#68717D] hover:bg-[#F5F6F7] hover:text-[#202832]"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#DC2626] px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-lg border border-[#D9DDE3] bg-white p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-[#E6E8EB] pb-2">
            <span className="text-xs font-semibold text-[#202832]">Notifications</span>
            <span className="text-[11px] text-[#68717D]">{unread} unread</span>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#68717D]">No notifications</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.is_read && onMarkRead(n.id)}
                  className={`cursor-pointer rounded-md border p-2.5 text-xs ${
                    n.is_read ? 'border-[#E6E8EB] bg-white' : 'border-l-2 border-[#FDBA74] border-l-[#F47721] bg-[#FFF7ED]'
                  }`}
                >
                  <p className="font-semibold text-[#202832]">{n.title}</p>
                  <p className="mt-0.5 text-[#68717D]">{n.body}</p>
                  <p className="mt-1 text-[10px] text-[#68717D]">{formatIstDateTime(n.created_at)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PermissionGuard({
  roles,
  children,
  fallback,
}: {
  roles: UserRole[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === 'owner' || roles.includes(user.role)) {
    return <>{children}</>;
  }
  return fallback ? (
    <>{fallback}</>
  ) : (
    <div className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#B91C1C]">
      <ShieldAlert className="h-4 w-4" />
      <span>You do not have permission to view this section.</span>
    </div>
  );
}

export function ActivityTimeline({
  items,
}: {
  items: Array<{ id: string; title: string; subtitle?: string; timestamp: string; badge?: React.ReactNode }>;
}) {
  if (!items.length) {
    return <p className="py-6 text-center text-xs text-[#68717D]">No activity recorded yet.</p>;
  }
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={item.id} className="relative flex gap-3 border-l-2 border-[#E6E8EB] pl-4">
          <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-[#F47721]" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#202832]">{item.title}</p>
              {item.badge}
            </div>
            {item.subtitle && <p className="mt-0.5 text-xs text-[#68717D]">{item.subtitle}</p>}
            <p className="mt-1 flex items-center gap-1 text-[11px] text-[#68717D]">
              <Clock className="h-3 w-3" /> {formatIstDateTime(item.timestamp)}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export interface MapPinItem {
  id: string;
  label: string;
  subtitle?: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m?: number | null;
  age_minutes?: number | null;
  is_stale?: boolean;
}

export function MapPanel({
  pins,
  title = 'Gujarat Field Coverage Map',
}: {
  pins: MapPinItem[];
  title?: string;
}) {
  const validPins = pins.filter((p) => p.latitude != null && p.longitude != null);
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="bg-[#F8FAFC]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#FF6900]">
            <MapPin className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <CardTitle>{title}</CardTitle>
            <p className="mt-0.5 text-xs text-[#68717D]">Duty-window GPS coordinates & freshness</p>
          </div>
        </div>
        <LiveIndicator label={`${validPins.length} active pins`} tone="neutral" />
      </CardHeader>
      <CardContent className="flex-1">
        <div className="h-full min-h-[260px] max-h-[340px] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {validPins.length === 0 ? (
              <div className="col-span-2 flex h-56 items-center justify-center text-xs text-[#68717D]">
                No GPS coordinates available for the selected filter.
              </div>
            ) : (
              validPins.map((pin) => (
                <div
                  key={pin.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.03)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#202832]">{pin.label}</span>
                      <LiveIndicator
                        label={pin.age_minutes != null ? `${pin.age_minutes}m ago` : 'Live'}
                        tone={pin.is_stale ? 'warning' : 'success'}
                      />
                    </div>
                    {pin.subtitle && <p className="mt-1 truncate text-[11px] text-[#68717D]">{pin.subtitle}</p>}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-[#F1F5F9] pt-2 text-[11px] tabular-nums text-[#68717D]">
                    <span>
                      {pin.latitude?.toFixed(4)}, {pin.longitude?.toFixed(4)}
                    </span>
                    {pin.accuracy_m != null && <span>±{Math.round(pin.accuracy_m)}m</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
