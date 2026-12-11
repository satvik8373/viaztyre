import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Check, X } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar } from '@/components/shared/DataDisplay';
import { ConfirmationDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/FormControls';
import { formatIstDateTime } from '@/utils/format';

export function VisitsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('');
  const [reviewTarget, setReviewTarget] = React.useState<{ id: string; status: 'approved' | 'rejected' } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['visits', statusFilter],
    queryFn: () => apiFetch<{ data: any[] }>(`/visits${statusFilter ? `?status=${statusFilter}` : ''}`),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: 'approved' | 'rejected'; reason: string }) =>
      apiFetch(`/visits/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visits'] });
      setReviewTarget(null);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'check_in_at', header: 'Visit Time (IST)', cell: ({ row }) => formatIstDateTime(row.original.check_in_at) },
    { accessorKey: 'staff_name', header: 'Staff' },
    {
      accessorKey: 'dealer_name',
      header: 'Dealer',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.dealer_name}</p>
          <p className="text-xs text-[#68717D]">{row.original.dealer_city}</p>
        </div>
      ),
    },
    {
      accessorKey: 'is_planned',
      header: 'Type',
      cell: ({ row }) => (
        <StatusBadge status={row.original.is_planned ? 'planned' : 'prospect'} label={row.original.is_planned ? 'Planned' : 'Unplanned'} />
      ),
    },
    { accessorKey: 'purpose', header: 'Purpose' },
    {
      accessorKey: 'outcome',
      header: 'Outcome',
      cell: ({ row }) => (row.original.outcome ? <StatusBadge status="active" label={row.original.outcome.replace(/_/g, ' ')} /> : '—'),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      header: 'Review',
      cell: ({ row }) =>
        row.original.status === 'submitted' ? (
          <div className="flex items-center gap-1">
            <Button variant="success" size="sm" onClick={() => setReviewTarget({ id: row.original.id, status: 'approved' })}>
              <Check className="h-3.5 w-3.5" />
            </Button>
            <Button variant="danger" size="sm" onClick={() => setReviewTarget({ id: row.original.id, status: 'rejected' })}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dealer Visits Register"
        description="Audit planned and unplanned field visits, outcomes, GPS coordinates and manager reviews."
        breadcrumbs={[{ label: 'Field Operations' }, { label: 'Dealer Visits' }]}
      />

      <FilterBar>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="">All Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="in_progress">In Progress</option>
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
        open={Boolean(reviewTarget)}
        onOpenChange={(o) => !o && setReviewTarget(null)}
        title={reviewTarget?.status === 'approved' ? 'Approve Dealer Visit' : 'Reject Dealer Visit'}
        description="This review decision is permanently recorded in the audit log."
        confirmLabel={reviewTarget?.status === 'approved' ? 'Approve' : 'Reject'}
        variant={reviewTarget?.status === 'approved' ? 'success' : 'danger'}
        requireReason
        onConfirm={(reason) => { if (reviewTarget) reviewMutation.mutate({ ...reviewTarget, reason: reason || 'Reviewed' }); }}
      />
    </div>
  );
}
