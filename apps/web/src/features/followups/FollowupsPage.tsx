import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Check, Plus } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar } from '@/components/shared/DataDisplay';
import { FormDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/FormControls';
import { formatIstDateTime } from '@/utils/format';

export function FollowupsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('open');
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ dealer_id: '', staff_id: '', subject: '', notes: '', due_at: '' });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['followups', statusFilter],
    queryFn: () => apiFetch<{ data: any[] }>(`/followups${statusFilter ? `?status=${statusFilter}` : ''}`),
  });

  const { data: dealers } = useQuery({
    queryKey: ['dealers', 'active'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; business_name: string }> }>('/dealers?status=active'),
  });

  const { data: staff } = useQuery({
    queryKey: ['staff', 'field'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; full_name: string }> }>('/staff?role=staff'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/followups', {
        method: 'POST',
        body: JSON.stringify({ ...form, due_at: new Date(form.due_at).toISOString() }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['followups'] });
      setOpen(false);
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/followups/${id}/complete`, { method: 'POST', body: JSON.stringify({ outcome_notes: 'Completed via Web Admin' }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['followups'] }),
  });

  const nowMs = Date.now();
  const columns: ColumnDef<any>[] = [
    { accessorKey: 'due_at', header: 'Due (IST)', cell: ({ row }) => formatIstDateTime(row.original.due_at) },
    { accessorKey: 'dealer_name', header: 'Dealer', cell: ({ row }) => <span className="font-medium">{row.original.dealer_name}</span> },
    { accessorKey: 'staff_name', header: 'Assigned To' },
    { accessorKey: 'subject', header: 'Subject' },
    {
      id: 'urgency',
      header: 'Status',
      cell: ({ row }) => {
        const isOverdue = row.original.status === 'open' && new Date(row.original.due_at).getTime() < nowMs;
        return <StatusBadge status={isOverdue ? 'rejected' : row.original.status} label={isOverdue ? 'Overdue' : undefined} />;
      },
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) =>
        row.original.status === 'open' ? (
          <Button variant="success" size="sm" onClick={() => completeMutation.mutate(row.original.id)}>
            <Check className="h-3.5 w-3.5" /> Complete
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Follow-ups"
        description="Track due today, overdue, upcoming and completed dealer follow-ups."
        breadcrumbs={[{ label: 'Commercial' }, { label: 'Follow-ups' }]}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New Follow-up
          </Button>
        }
      />

      <FilterBar>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="">All Follow-ups</option>
          <option value="open">Open / Overdue</option>
          <option value="completed">Completed</option>
        </Select>
      </FilterBar>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
      />

      <FormDialog open={open} onOpenChange={setOpen} title="Schedule Follow-up">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Dealer</Label>
            <Select value={form.dealer_id} onChange={(e) => setForm({ ...form, dealer_id: e.target.value })} required>
              <option value="">Select Dealer</option>
              {(dealers?.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.business_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Assigned Staff</Label>
            <Select value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} required>
              <option value="">Select Staff</option>
              {(staff?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Subject</Label>
            <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
          </div>
          <div>
            <Label>Due Date & Time</Label>
            <Input type="datetime-local" value={form.due_at} onChange={(e) => setForm({ ...form, due_at: e.target.value })} required />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Save Follow-up
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
