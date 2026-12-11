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
import { Input, Select } from '@/components/ui/FormControls';
import { formatIstDateTime } from '@/utils/format';

export function AttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = React.useState('');
  const [exceptionFilter, setExceptionFilter] = React.useState('');
  const [reviewTarget, setReviewTarget] = React.useState<{ id: string; decision: 'approved' | 'rejected' } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['attendance', date, exceptionFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (date) p.set('date', date);
      if (exceptionFilter) p.set('exceptionStatus', exceptionFilter);
      return apiFetch<{ data: any[] }>(`/attendance?${p.toString()}`);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision, notes }: { id: string; decision: 'approved' | 'rejected'; notes?: string }) =>
      apiFetch(`/attendance/${id}/exception-review`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      setReviewTarget(null);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'attendance_date', header: 'Date' },
    { accessorKey: 'staff_name', header: 'Staff', cell: ({ row }) => <span className="font-medium">{row.original.staff_name}</span> },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    { accessorKey: 'check_in_at', header: 'Check-In (IST)', cell: ({ row }) => formatIstDateTime(row.original.check_in_at) },
    { accessorKey: 'check_out_at', header: 'Check-Out (IST)', cell: ({ row }) => formatIstDateTime(row.original.check_out_at) },
    {
      accessorKey: 'working_minutes',
      header: 'Duration',
      cell: ({ row }) => {
        const mins = Number(row.original.working_minutes || 0);
        return mins > 0 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : 'Active';
      },
    },
    {
      accessorKey: 'gps_exception_reason',
      header: 'GPS Exception',
      cell: ({ row }) =>
        row.original.exception_status !== 'none' ? (
          <div className="space-y-1">
            <StatusBadge status={row.original.exception_status} />
            <p className="text-[11px] text-[#68717D]">{row.original.gps_exception_reason}</p>
          </div>
        ) : (
          <span className="text-xs text-[#68717D]">±{Math.round(row.original.check_in_accuracy_m || 0)}m OK</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Session',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      header: 'Review',
      cell: ({ row }) =>
        row.original.exception_status === 'pending' ? (
          <div className="flex items-center gap-1">
            <Button
              variant="success"
              size="sm"
              onClick={() => setReviewTarget({ id: row.original.id, decision: 'approved' })}
            >
              <Check className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setReviewTarget({ id: row.original.id, decision: 'rejected' })}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance Register"
        description="Daily check-in/out sessions, working hours, GPS verification and manager exception review."
        breadcrumbs={[{ label: 'Field Operations' }, { label: 'Attendance' }]}
      />

      <FilterBar>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        <Select value={exceptionFilter} onChange={(e) => setExceptionFilter(e.target.value)} className="w-48">
          <option value="">All GPS States</option>
          <option value="pending">Pending Exception</option>
          <option value="approved">Approved Exception</option>
          <option value="rejected">Rejected Exception</option>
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
        title={reviewTarget?.decision === 'approved' ? 'Approve GPS Exception' : 'Reject GPS Exception'}
        description="Record your review decision in the attendance audit trail."
        confirmLabel={reviewTarget?.decision === 'approved' ? 'Approve' : 'Reject'}
        variant={reviewTarget?.decision === 'approved' ? 'success' : 'danger'}
        requireReason={reviewTarget?.decision === 'rejected'}
        onConfirm={(notes) => { if (reviewTarget) reviewMutation.mutate({ ...reviewTarget, notes }); }}
      />
    </div>
  );
}
