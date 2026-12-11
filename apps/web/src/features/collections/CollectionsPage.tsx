import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Check, X, RotateCcw } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar } from '@/components/shared/DataDisplay';
import { ConfirmationDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/FormControls';
import { formatINR, formatIstDate } from '@/utils/format';

export function CollectionsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('');
  const [actionTarget, setActionTarget] = React.useState<{ id: string; action: 'verify' | 'reject' | 'reverse' } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['collections', statusFilter],
    queryFn: () => apiFetch<{ data: any[] }>(`/collections${statusFilter ? `?status=${statusFilter}` : ''}`),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'verify' | 'reject' | 'reverse'; reason?: string }) =>
      apiFetch(`/collections/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['collections'] });
      setActionTarget(null);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'collection_number', header: 'Receipt #', cell: ({ row }) => <span className="font-semibold">{row.original.collection_number}</span> },
    { accessorKey: 'collection_date', header: 'Date', cell: ({ row }) => formatIstDate(row.original.collection_date) },
    { accessorKey: 'dealer_name', header: 'Dealer' },
    { accessorKey: 'staff_name', header: 'Collected By' },
    {
      accessorKey: 'payment_mode',
      header: 'Mode & Ref',
      cell: ({ row }) => (
        <div>
          <span className="uppercase font-medium">{row.original.payment_mode.replace('_', '/')}</span>
          {row.original.reference_no && <p className="text-xs text-[#68717D]">{row.original.reference_no}</p>}
        </div>
      ),
    },
    { accessorKey: 'amount', header: 'Amount', cell: ({ row }) => <span className="font-semibold">{formatINR(row.original.amount)}</span> },
    { accessorKey: 'status', header: 'Verification', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {row.original.status === 'pending_verification' && (
            <>
              <Button variant="success" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'verify' })}>
                <Check className="h-3.5 w-3.5" /> Verify
              </Button>
              <Button variant="danger" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'reject' })}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          {row.original.status === 'verified' && (
            <Button variant="outline" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'reverse' })}>
              <RotateCcw className="h-3.5 w-3.5" /> Reverse
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Collections Verification"
        description="Verify field payment collections. Only verified collections count toward verified collection KPIs."
        breadcrumbs={[{ label: 'Commercial' }, { label: 'Collections' }]}
      />

      <FilterBar>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-52">
          <option value="">All Statuses</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="reversed">Reversed</option>
        </Select>
      </FilterBar>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
      />

      <ConfirmationDialog
        open={Boolean(actionTarget)}
        onOpenChange={(o) => !o && setActionTarget(null)}
        title={`Confirm Collection ${actionTarget?.action?.toUpperCase()}`}
        description="Accounts verification and reversals are permanently audit logged."
        confirmLabel={actionTarget?.action === 'verify' ? 'Verify Payment' : 'Confirm'}
        variant={actionTarget?.action === 'verify' ? 'success' : 'danger'}
        requireReason={actionTarget?.action !== 'verify'}
        onConfirm={(reason) => { if (actionTarget) actionMutation.mutate({ ...actionTarget, reason }); }}
      />
    </div>
  );
}
