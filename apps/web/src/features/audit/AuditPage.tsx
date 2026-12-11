import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar, SearchInput } from '@/components/shared/DataDisplay';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { formatIstDateTime } from '@/utils/format';

export function AuditPage() {
  const [actionSearch, setActionSearch] = React.useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audit-logs', actionSearch],
    queryFn: () => apiFetch<{ data: any[] }>(`/audit-logs${actionSearch ? `?action=${actionSearch}` : ''}`),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'created_at', header: 'Timestamp (IST)', cell: ({ row }) => formatIstDateTime(row.original.created_at) },
    {
      accessorKey: 'actor_name',
      header: 'Actor',
      cell: ({ row }) => (
        <span>
          {row.original.actor_name || 'System'} {row.original.actor_code ? `(${row.original.actor_code})` : ''}
        </span>
      ),
    },
    { accessorKey: 'action', header: 'Action', cell: ({ row }) => <StatusBadge status="active" label={row.original.action} /> },
    { accessorKey: 'entity_type', header: 'Entity' },
    {
      accessorKey: 'new_values_json',
      header: 'Details',
      cell: ({ row }) => (
        <code className="block max-w-md truncate text-[11px] text-[#68717D]">
          {row.original.new_values_json || '—'}
        </code>
      ),
    },
    { accessorKey: 'ip_address', header: 'IP', cell: ({ row }) => row.original.ip_address || '—' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Log"
        description="Append-only trail of approvals, rejections, role changes, exports and system configuration."
        breadcrumbs={[{ label: 'Intelligence & Admin' }, { label: 'Audit Log' }]}
      />

      <FilterBar>
        <SearchInput value={actionSearch} onChange={setActionSearch} placeholder="Filter by action (e.g. ORDER_APPROVED)..." />
      </FilterBar>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
      />
    </div>
  );
}
