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
import { Input, Label } from '@/components/ui/FormControls';
import { formatINR } from '@/utils/format';

interface Territory {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  is_active: number;
  staff_count: number;
  dealer_count: number;
  approved_sales: number;
}

export function TerritoriesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Territory | null>(null);
  const [form, setForm] = React.useState({ code: '', name: '', city: '', state: 'Gujarat' });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['territories'],
    queryFn: () => apiFetch<{ data: Territory[] }>('/territories'),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return apiFetch(`/territories/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) });
      }
      return apiFetch('/territories', { method: 'POST', body: JSON.stringify(form) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['territories'] });
      setOpen(false);
      setEditing(null);
    },
  });

  const columns: ColumnDef<Territory>[] = [
    { accessorKey: 'code', header: 'Code' },
    { accessorKey: 'name', header: 'Territory Name', cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: 'city', header: 'City' },
    { accessorKey: 'state', header: 'State' },
    { accessorKey: 'staff_count', header: 'Active Staff' },
    { accessorKey: 'dealer_count', header: 'Dealers' },
    { accessorKey: 'approved_sales', header: 'Approved Sales', cell: ({ row }) => formatINR(row.original.approved_sales) },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setEditing(row.original);
            setForm({
              code: row.original.code,
              name: row.original.name,
              city: row.original.city,
              state: row.original.state,
            });
            setOpen(true);
          }}
        >
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Territory & Area Management"
        description="Configure Gujarat operational territories, staff coverage and dealer mapping."
        breadcrumbs={[{ label: 'Master Data' }, { label: 'Territories' }]}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setForm({ code: '', name: '', city: '', state: 'Gujarat' });
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> New Territory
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

      <FormDialog open={open} onOpenChange={setOpen} title={editing ? 'Edit Territory' : 'Create Territory'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Code</Label>
            <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="GUJ-BVD" required />
          </div>
          <div>
            <Label>Territory Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bhavnagar & Amreli" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>City</Label>
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            </div>
            <div>
              <Label>State</Label>
              <Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
