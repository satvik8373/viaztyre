import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Users, MapPin, ShoppingCart, IndianRupee, BellRing, Target, ClipboardCheck } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { useAuth } from '@/app/providers/AuthProvider';
import { PageHeader } from '@/components/shared/AppShell';
import { FilterBar } from '@/components/shared/DataDisplay';
import { KPIStatCard, ChartCard } from '@/components/shared/KPIStatCard';
import { MapPanel, ActivityTimeline } from '@/components/shared/IdentityAndGuards';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { LoadingSkeleton, ErrorState } from '@/components/shared/FeedbackStates';
import { Input, Select } from '@/components/ui/FormControls';
import { formatINR, getTodayIst } from '@/utils/format';

export function DashboardPage() {
  const { user } = useAuth();
  const [date, setDate] = React.useState(getTodayIst());
  const [territoryId, setTerritoryId] = React.useState('');
  const [staffId, setStaffId] = React.useState('');

  const { data: territories } = useQuery({
    queryKey: ['territories'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/territories'),
  });

  const { data: staffList } = useQuery({
    queryKey: ['staff', 'all'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; full_name: string; role: string }> }>('/staff?role=staff'),
  });

  const params = new URLSearchParams({ date });
  if (territoryId) params.set('territoryId', territoryId);
  if (staffId) params.set('staffId', staffId);

  const { data: dashRes, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', date, territoryId, staffId],
    queryFn: () => apiFetch<{ data: any }>(`/reports/dashboard?${params.toString()}`),
  });

  const { data: liveRes } = useQuery({
    queryKey: ['locations-live', territoryId],
    queryFn: () => apiFetch<{ data: any[] }>(`/locations/live${territoryId ? `?territoryId=${territoryId}` : ''}`),
  });

  const d = dashRes?.data;
  const totalTicks = 32;
  const achievementPct = d?.target_achievement_pct ?? 0;
  const filledTicks = Math.min(totalTicks, Math.max(0, Math.round((achievementPct / 100) * totalTicks)));
  const maxTerritorySales = Math.max(1, ...(d?.territory_breakdown ?? []).map((t: any) => Number(t.approved_sales || 0)));

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Welcome back, ${user?.full_name?.split(' ')[0] || 'Operations'}`}
        description="Real-time field attendance, dealer visits, orders, verified collections, and territory targets."
        breadcrumbs={[{ label: 'Overview' }, { label: 'Operations Dashboard' }]}
      />

      <FilterBar>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#68717D]">Date:</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        </div>
        <Select value={territoryId} onChange={(e) => setTerritoryId(e.target.value)} className="w-full sm:w-52">
          <option value="">All Territories</option>
          {(territories?.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full sm:w-48">
          <option value="">All Field Staff</option>
          {(staffList?.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.full_name}
            </option>
          ))}
        </Select>
      </FilterBar>

      {isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => refetch()} />
      ) : d ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KPIStatCard
              label="Staff Checked-In"
              value={`${d.staff_checked_in} / ${d.staff_total}`}
              subtext={`${d.staff_checked_in_today} check-ins on ${d.date}`}
              badge="Live Duty"
              icon={<Users className="h-5 w-5" strokeWidth={1.75} />}
              tone="orange"
            />
            <KPIStatCard
              label="Visits (Planned / Total)"
              value={`${d.planned_visits_completed} / ${d.planned_visits_total}`}
              subtext={`${d.productive_visits} productive of ${d.total_visits} visits`}
              badge="Field"
              icon={<ClipboardCheck className="h-5 w-5" strokeWidth={1.75} />}
              tone="success"
            />
            <KPIStatCard
              label="Orders (Submitted)"
              value={formatINR(d.orders_value)}
              subtext={`${d.orders_count} orders today`}
              badge={`${d.pending_orders_count} pending`}
              icon={<ShoppingCart className="h-5 w-5" strokeWidth={1.75} />}
            />
            <KPIStatCard
              label="Verified Collections"
              value={formatINR(d.verified_collections)}
              subtext={`${formatINR(d.pending_collections)} pending`}
              badge={`${d.pending_collections_count} queue`}
              icon={<IndianRupee className="h-5 w-5" strokeWidth={1.75} />}
              tone="success"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <KPIStatCard
              label="Follow-ups Due / Overdue"
              value={`${d.followups_due_today} / ${d.followups_overdue}`}
              subtext="Asia/Kolkata schedule"
              badge={d.followups_overdue > 0 ? 'Action Needed' : 'On Track'}
              icon={<BellRing className="h-5 w-5" strokeWidth={1.75} />}
              tone={d.followups_overdue > 0 ? 'danger' : 'default'}
            />
            <KPIStatCard
              label="Monthly Target Achievement"
              value={d.target_achievement_pct !== null ? `${d.target_achievement_pct}%` : 'N/A'}
              subtext={`${formatINR(d.monthly_actual_value)} of ${formatINR(d.monthly_target_value)}`}
              badge="Monthly Goal"
              icon={<Target className="h-5 w-5" strokeWidth={1.75} />}
              tone="orange"
            />
            <KPIStatCard
              label="Active GPS Pins"
              value={(liveRes?.data ?? []).filter((p) => p.latitude != null).length}
              subtext="Duty-window only tracking"
              badge="Privacy Guarded"
              icon={<MapPin className="h-5 w-5" strokeWidth={1.75} />}
              tone="orange"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ChartCard
              title="Approved Sales by Territory"
              subtitle="Derived from approved sales orders"
            >
              <div className="space-y-5">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.territory_breakdown ?? []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="territory" tick={{ fontSize: 11, fill: '#68717D' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#68717D' }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(val: number) => formatINR(val)} />
                      <Bar dataKey="approved_sales" name="Approved Sales" fill="#FF6900" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 border-t border-[#F1F5F9] pt-3">
                  {(d.territory_breakdown ?? []).slice(0, 4).map((t: any, idx: number) => {
                    const widthPct = Math.max(8, Math.round((Number(t.approved_sales || 0) / maxTerritorySales) * 100));
                    return (
                      <div key={t.territory} className="flex items-center gap-3 text-xs">
                        <span className="w-4 font-semibold text-[#68717D]">{idx + 1}.</span>
                        <span className="w-40 truncate font-medium text-[#202832]">{t.territory}</span>
                        <div className="flex-1 overflow-hidden rounded-full bg-[#F1F5F9]">
                          <div
                            className="h-2 rounded-full bg-[#FF6900]"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span className="w-20 text-right font-semibold tabular-nums text-[#202832]">
                          {formatINR(t.approved_sales)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </ChartCard>

            <MapPanel
              title="Live Field Team Locations"
              pins={(liveRes?.data ?? []).map((p) => ({
                id: p.user_id,
                label: p.full_name,
                subtitle: `${p.territory_name || 'Unassigned'} • ${p.attendance_status || 'Not checked in'}`,
                latitude: p.latitude,
                longitude: p.longitude,
                accuracy_m: p.accuracy_m,
                age_minutes: p.last_ping_age_minutes,
                is_stale: p.is_stale,
              }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ChartCard
              title="Monthly Target Utilization"
              subtitle="Approved sales vs assigned team target"
              action={
                <span className="rounded-full bg-[#FF6900] px-2.5 py-0.5 text-xs font-semibold text-white">
                  {d.target_achievement_pct !== null ? `${d.target_achievement_pct}%` : 'N/A'}
                </span>
              }
            >
              <div className="space-y-5">
                <div className="flex items-center gap-1" aria-label="Target achievement meter">
                  {Array.from({ length: totalTicks }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-8 flex-1 rounded-full transition-colors ${
                        idx < filledTicks ? 'bg-[#FF6900]' : 'bg-[#E2E8F0]'
                      }`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <p className="text-[11px] font-medium text-[#68717D]">Approved Sales</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#202832]">
                      {formatINR(d.monthly_actual_value)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                    <p className="text-[11px] font-medium text-[#68717D]">Assigned Target</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-[#202832]">
                      {formatINR(d.monthly_target_value)}
                    </p>
                  </div>
                </div>
              </div>
            </ChartCard>

            <ChartCard title="Recent System & Field Activity" subtitle="Latest audited actions">
              <ActivityTimeline
                items={(d.recent_activities ?? []).slice(0, 5).map((a: any) => ({
                  id: a.id,
                  title: `${a.action.replace(/_/g, ' ')} (${a.entity_type})`,
                  subtitle: a.actor_name ? `By ${a.actor_name}` : 'System',
                  timestamp: a.created_at,
                  badge: <StatusBadge status="active" label={a.entity_type} />,
                }))}
              />
            </ChartCard>
          </div>
        </>
      ) : null}
    </div>
  );
}
