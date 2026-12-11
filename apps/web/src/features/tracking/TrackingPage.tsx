import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { MapPanel } from '@/components/shared/IdentityAndGuards';
import { DataTable, FilterBar } from '@/components/shared/DataDisplay';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Input, Select } from '@/components/ui/FormControls';
import { formatIstDateTime, getTodayIst } from '@/utils/format';

export function TrackingPage() {
  const [selectedStaff, setSelectedStaff] = React.useState('');
  const [date, setDate] = React.useState(getTodayIst());

  const { data: liveRes } = useQuery({
    queryKey: ['locations-live'],
    queryFn: () => apiFetch<{ data: any[] }>('/locations/live'),
    refetchInterval: 30000,
  });

  const { data: historyRes, isLoading: histLoading } = useQuery({
    queryKey: ['locations-history', selectedStaff, date],
    enabled: Boolean(selectedStaff),
    queryFn: () => apiFetch<{ data: any[] }>(`/locations/history?staffId=${selectedStaff}&date=${date}`),
  });

  const liveColumns: ColumnDef<any>[] = [
    { accessorKey: 'full_name', header: 'Staff', cell: ({ row }) => <span className="font-medium">{row.original.full_name}</span> },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    {
      accessorKey: 'attendance_status',
      header: 'Duty Status',
      cell: ({ row }) => <StatusBadge status={row.original.attendance_status || 'absent'} />,
    },
    {
      id: 'coords',
      header: 'Last GPS',
      cell: ({ row }) =>
        row.original.latitude != null
          ? `${Number(row.original.latitude).toFixed(4)}, ${Number(row.original.longitude).toFixed(4)} (±${Math.round(row.original.accuracy_m || 0)}m)`
          : 'No ping',
    },
    {
      accessorKey: 'last_ping_age_minutes',
      header: 'Freshness',
      cell: ({ row }) =>
        row.original.last_ping_age_minutes != null ? (
          <StatusBadge
            status={row.original.is_stale ? 'pending' : 'active'}
            label={`${row.original.last_ping_age_minutes}m ago`}
          />
        ) : (
          '—'
        ),
    },
    {
      accessorKey: 'battery_pct',
      header: 'Battery',
      cell: ({ row }) => (row.original.battery_pct != null ? `${row.original.battery_pct}%` : '—'),
    },
  ];

  const histColumns: ColumnDef<any>[] = [
    { accessorKey: 'recorded_at', header: 'Recorded (IST)', cell: ({ row }) => formatIstDateTime(row.original.recorded_at) },
    {
      id: 'coords',
      header: 'Coordinates',
      cell: ({ row }) => `${Number(row.original.latitude).toFixed(5)}, ${Number(row.original.longitude).toFixed(5)}`,
    },
    { accessorKey: 'accuracy_m', header: 'Accuracy', cell: ({ row }) => `±${Math.round(row.original.accuracy_m || 0)}m` },
    { accessorKey: 'battery_pct', header: 'Battery', cell: ({ row }) => (row.original.battery_pct != null ? `${row.original.battery_pct}%` : '—') },
    {
      accessorKey: 'is_low_accuracy',
      header: 'Quality Flag',
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_low_accuracy ? 'pending' : 'active'} label={row.original.is_low_accuracy ? 'Low Accuracy' : 'Good'} />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Live Tracking & Route History"
        description="Duty-window-only GPS visibility with accuracy, freshness and route playback. Tracking stops immediately on check-out."
        breadcrumbs={[{ label: 'Field Operations' }, { label: 'Live Tracking' }]}
      />

      <MapPanel
        title="Live Field Staff Pins"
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

      <DataTable data={liveRes?.data ?? []} columns={liveColumns} />

      <div className="space-y-3 pt-2">
        <h2 className="text-base font-semibold text-[#202832]">Route History</h2>
        <FilterBar>
          <Select value={selectedStaff} onChange={(e) => setSelectedStaff(e.target.value)} className="w-56">
            <option value="">Select Staff for Route History</option>
            {(liveRes?.data ?? []).map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.full_name}
              </option>
            ))}
          </Select>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        </FilterBar>
        {selectedStaff && (
          <DataTable
            data={historyRes?.data ?? []}
            columns={histColumns}
            isLoading={histLoading}
            emptyTitle="No GPS pings for this date"
          />
        )}
      </div>
    </div>
  );
}
