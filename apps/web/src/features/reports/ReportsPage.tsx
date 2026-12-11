import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { apiFetch, getStoredToken } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar, ExportMenu } from '@/components/shared/DataDisplay';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Input, Select } from '@/components/ui/FormControls';
import { formatINR, getTodayIst } from '@/utils/format';

export function ReportsPage() {
  const [tab, setTab] = React.useState<'daily' | 'sales'>('daily');
  const [date, setDate] = React.useState(getTodayIst());

  const { data: dailyRes, isLoading: dailyLoading } = useQuery({
    queryKey: ['report-daily', date],
    enabled: tab === 'daily',
    queryFn: () => apiFetch<{ data: any[] }>(`/reports/daily?date=${date}`),
  });

  const { data: salesRes, isLoading: salesLoading } = useQuery({
    queryKey: ['report-sales'],
    enabled: tab === 'sales',
    queryFn: () => apiFetch<{ data: any[] }>('/reports/sales'),
  });

  const handleExport = async (type: 'sales' | 'collections') => {
    const token = getStoredToken();
    const res = await fetch(`/api/v1/reports/export?type=${type}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `viaz-${type}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dailyCols: ColumnDef<any>[] = [
    { accessorKey: 'full_name', header: 'Staff', cell: ({ row }) => <span className="font-medium">{row.original.full_name}</span> },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    { accessorKey: 'attendance_status', header: 'Attendance', cell: ({ row }) => <StatusBadge status={row.original.attendance_status} /> },
    {
      id: 'visits',
      header: 'Visits (Prod / Total)',
      cell: ({ row }) => `${row.original.visits_productive} / ${row.original.visits_total}`,
    },
    { accessorKey: 'orders_count', header: 'Orders' },
    { accessorKey: 'orders_approved_value', header: 'Approved Sales', cell: ({ row }) => formatINR(row.original.orders_approved_value) },
    { accessorKey: 'collections_verified', header: 'Verified Collections', cell: ({ row }) => formatINR(row.original.collections_verified) },
    { accessorKey: 'collections_pending', header: 'Pending Collections', cell: ({ row }) => formatINR(row.original.collections_pending) },
  ];

  const salesCols: ColumnDef<any>[] = [
    { accessorKey: 'order_date', header: 'Date' },
    { accessorKey: 'order_number', header: 'Order #', cell: ({ row }) => <span className="font-semibold">{row.original.order_number}</span> },
    { accessorKey: 'dealer_name', header: 'Dealer' },
    { accessorKey: 'staff_name', header: 'Staff' },
    { accessorKey: 'territory_name', header: 'Territory' },
    { accessorKey: 'grand_total', header: 'Total', cell: ({ row }) => formatINR(row.original.grand_total) },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        description="Reconciled daily staff performance, sales registers and verified collection exports."
        breadcrumbs={[{ label: 'Intelligence & Admin' }, { label: 'Reports' }]}
        actions={
          <>
            <ExportMenu label="Export Sales CSV" onExportCsv={() => handleExport('sales')} />
            <ExportMenu label="Export Collections CSV" onExportCsv={() => handleExport('collections')} />
          </>
        }
      />

      <FilterBar>
        <Select value={tab} onChange={(e) => setTab(e.target.value as any)} className="w-52">
          <option value="daily">Daily Staff Report</option>
          <option value="sales">Sales Orders Report</option>
        </Select>
        {tab === 'daily' && <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />}
      </FilterBar>

      {tab === 'daily' ? (
        <DataTable data={dailyRes?.data ?? []} columns={dailyCols} isLoading={dailyLoading} />
      ) : (
        <DataTable data={salesRes?.data ?? []} columns={salesCols} isLoading={salesLoading} />
      )}
    </div>
  );
}
