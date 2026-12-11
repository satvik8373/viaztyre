import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable } from '@/components/shared/DataDisplay';
import { FormDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { formatINR } from '@/utils/format';

export function TargetsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({
    staff_id: '',
    period_type: 'monthly',
    period_start: '2026-12-01',
    period_end: '2026-12-31',
    target_order_value: 300000,
    target_order_qty: 1000,
    target_visits: 50,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['targets'],
    queryFn: () => apiFetch<{ data: any[] }>('/targets'),
  });

  const { data: staff } = useQuery({
    queryKey: ['staff', 'field'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; full_name: string }> }>('/staff?role=staff'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/targets', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          target_order_value: Number(form.target_order_value),
          target_order_qty: Number(form.target_order_qty),
          target_visits: Number(form.target_visits),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['targets'] });
      setOpen(false);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'staff_name', header: 'Staff', cell: ({ row }) => <span className="font-medium">{row.original.staff_name}</span> },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    {
      id: 'period',
      header: 'Period',
      cell: ({ row }) => `${row.original.period_start} to ${row.original.period_end}`,
    },
    { accessorKey: 'target_order_value', header: 'Target Value', cell: ({ row }) => formatINR(row.original.target_order_value) },
    { accessorKey: 'actual_order_value', header: 'Approved Actual', cell: ({ row }) => formatINR(row.original.actual_order_value) },
    {
      accessorKey: 'achievement_pct',
      header: 'Achievement',
      cell: ({ row }) => {
        const pct = row.original.achievement_pct;
        if (pct === null || pct === undefined) return 'N/A';
        return <StatusBadge status={pct >= 80 ? 'approved' : pct >= 40 ? 'submitted' : 'pending'} label={`${pct}%`} />;
      },
    },
    {
      id: 'visits',
      header: 'Visits (Actual / Target)',
      cell: ({ row }) => `${row.original.actual_visits} / ${row.original.target_visits} (${row.original.productive_visits} productive)`,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Targets & Performance"
        description="Assign monthly/weekly targets and track actual approved order value and productive visits."
        breadcrumbs={[{ label: 'Intelligence & Admin' }, { label: 'Targets' }]}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Assign Target
          </Button>
        }
      />

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
      />

      <FormDialog open={open} onOpenChange={setOpen} title="Assign Sales Target">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Staff Member</Label>
            <Select value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} required>
              <option value="">Select Staff</option>
              {(staff?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Period Start</Label>
              <Input type="date" value={form.period_start} onChange={(e) => setForm({ ...form, period_start: e.target.value })} required />
            </div>
            <div>
              <Label>Period End</Label>
              <Input type="date" value={form.period_end} onChange={(e) => setForm({ ...form, period_end: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Target Value (₹)</Label>
              <Input type="number" value={form.target_order_value} onChange={(e) => setForm({ ...form, target_order_value: Number(e.target.value) })} required />
            </div>
            <div>
              <Label>Target Qty</Label>
              <Input type="number" value={form.target_order_qty} onChange={(e) => setForm({ ...form, target_order_qty: Number(e.target.value) })} required />
            </div>
            <div>
              <Label>Target Visits</Label>
              <Input type="number" value={form.target_visits} onChange={(e) => setForm({ ...form, target_visits: Number(e.target.value) })} required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Save Target
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
