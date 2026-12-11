import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus, CheckCircle2, Eye } from 'lucide-react';
import { apiFetch, getStoredToken } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar, SearchInput, ExportMenu, FileUploader } from '@/components/shared/DataDisplay';
import { FormDialog, DetailDrawer } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ActivityTimeline } from '@/components/shared/IdentityAndGuards';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select, Textarea } from '@/components/ui/FormControls';
import { formatINR } from '@/utils/format';

interface Dealer {
  id: string;
  dealer_code: string;
  business_name: string;
  dealer_type: string;
  contact_name: string;
  phone: string;
  gstin: string | null;
  address_line: string;
  city: string;
  territory_id: string | null;
  territory_name: string | null;
  assigned_staff_id: string | null;
  assigned_staff_name: string | null;
  status: string;
  manual_balance: number;
}

export function DealersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<Dealer | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    business_name: '',
    dealer_type: 'retailer',
    contact_name: '',
    phone: '',
    gstin: '',
    address_line: '',
    city: '',
    territory_id: '',
    assigned_staff_id: '',
    manual_balance: 0,
    notes: '',
  });

  const { data: dealersRes, isLoading, error, refetch } = useQuery({
    queryKey: ['dealers', search, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      return apiFetch<{ data: Dealer[] }>(`/dealers?${p.toString()}`);
    },
  });

  const { data: territories } = useQuery({
    queryKey: ['territories'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/territories'),
  });

  const { data: staff } = useQuery({
    queryKey: ['staff', 'field'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; full_name: string }> }>('/staff?role=staff'),
  });

  const { data: timelineRes } = useQuery({
    queryKey: ['dealer-timeline', selected?.id],
    enabled: Boolean(selected?.id),
    queryFn: () => apiFetch<{ data: { visits: any[]; orders: any[]; collections: any[]; followups: any[] } }>(`/dealers/${selected!.id}/timeline`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/dealers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          territory_id: form.territory_id || null,
          assigned_staff_id: form.assigned_staff_id || null,
          manual_balance: Number(form.manual_balance || 0),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealers'] });
      setOpen(false);
      setErrorMsg(null);
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/dealers/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealers'] });
      setSelected(null);
    },
  });

  const handleExport = async () => {
    const token = getStoredToken();
    const res = await fetch('/api/v1/dealers/export', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'viaz-dealers-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (file: File) => {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = vals[i] || '';
      });
      return {
        business_name: obj.business_name || 'Imported Dealer',
        contact_name: obj.contact_name || 'Manager',
        phone: obj.phone || '9000000000',
        address_line: obj.address_line || obj.city || 'Gujarat',
        city: obj.city || 'Ahmedabad',
        dealer_type: (obj.dealer_type as any) || 'retailer',
      };
    });
    await apiFetch('/dealers/import', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, rows }),
    });
    qc.invalidateQueries({ queryKey: ['dealers'] });
  };

  const columns: ColumnDef<Dealer>[] = [
    { accessorKey: 'dealer_code', header: 'Code' },
    {
      accessorKey: 'business_name',
      header: 'Dealer / Business',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-[#202832]">{row.original.business_name}</p>
          <p className="text-xs text-[#68717D]">
            {row.original.contact_name} • {row.original.phone}
          </p>
        </div>
      ),
    },
    { accessorKey: 'city', header: 'City' },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    { accessorKey: 'assigned_staff_name', header: 'Assigned Staff', cell: ({ row }) => row.original.assigned_staff_name || '—' },
    {
      accessorKey: 'manual_balance',
      header: 'Manual Balance',
      cell: ({ row }) => formatINR(row.original.manual_balance),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="sm" onClick={() => setSelected(row.original)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {row.original.status === 'prospect' && (
            <Button variant="success" size="sm" onClick={() => approveMutation.mutate(row.original.id)}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
            </Button>
          )}
        </div>
      ),
    },
  ];

  const timelineItems = React.useMemo(() => {
    if (!timelineRes?.data) return [];
    const { visits, orders, collections, followups } = timelineRes.data;
    return [
      ...visits.map((v) => ({
        id: `v-${v.id}`,
        title: `Visit (${v.outcome || v.status})`,
        subtitle: `${v.purpose} • By ${v.staff_name}`,
        timestamp: v.check_in_at,
        badge: <StatusBadge status={v.status} />,
      })),
      ...orders.map((o) => ({
        id: `o-${o.id}`,
        title: `Order ${o.order_number} (${formatINR(o.grand_total)})`,
        subtitle: `By ${o.staff_name}`,
        timestamp: o.created_at,
        badge: <StatusBadge status={o.status} />,
      })),
      ...collections.map((c) => ({
        id: `c-${c.id}`,
        title: `Collection ${c.collection_number} (${formatINR(c.amount)})`,
        subtitle: `${c.payment_mode.toUpperCase()} • ${c.reference_no || 'No ref'}`,
        timestamp: c.created_at,
        badge: <StatusBadge status={c.status} />,
      })),
      ...followups.map((f) => ({
        id: `f-${f.id}`,
        title: `Follow-up: ${f.subject}`,
        subtitle: `Assigned to ${f.staff_name}`,
        timestamp: f.due_at,
        badge: <StatusBadge status={f.status} />,
      })),
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [timelineRes]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dealer CRM"
        description="Manage distributors, retailers, fleet accounts, prospects and full interaction timelines."
        breadcrumbs={[{ label: 'Master Data' }, { label: 'Dealers CRM' }]}
        actions={
          <>
            <FileUploader label="Import CSV" onFileSelected={handleImportCsv} />
            <ExportMenu onExportCsv={handleExport} />
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Add Dealer
            </Button>
          </>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search dealer, code, city, phone..." />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="prospect">Prospect</option>
          <option value="inactive">Inactive</option>
        </Select>
      </FilterBar>

      <DataTable
        data={dealersRes?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        onRowClick={(r) => setSelected(r)}
      />

      <FormDialog open={open} onOpenChange={setOpen} title="Add Dealer" description="Duplicate phone or GSTIN is automatically flagged.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          {errorMsg && <div className="rounded border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs text-[#B91C1C]">{errorMsg}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Business Name</Label>
              <Input value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} required />
            </div>
            <div>
              <Label>Dealer Type</Label>
              <Select value={form.dealer_type} onChange={(e) => setForm({ ...form, dealer_type: e.target.value })}>
                <option value="distributor">Distributor</option>
                <option value="retailer">Retailer</option>
                <option value="fleet">Fleet</option>
                <option value="prospect">Prospect</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Contact Person</Label>
              <Input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} required />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>GSTIN (Optional)</Label>
              <Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} placeholder="24AABCU..." />
            </div>
            <div>
              <Label>City</Label>
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            </div>
          </div>
          <div>
            <Label>Address</Label>
            <Input value={form.address_line} onChange={(e) => setForm({ ...form, address_line: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Territory</Label>
              <Select value={form.territory_id} onChange={(e) => setForm({ ...form, territory_id: e.target.value })}>
                <option value="">Select Territory</option>
                {(territories?.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Assigned Staff</Label>
              <Select value={form.assigned_staff_id} onChange={(e) => setForm({ ...form, assigned_staff_id: e.target.value })}>
                <option value="">Select Staff</option>
                {(staff?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </Select>
            </div>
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
              {createMutation.isPending ? 'Saving...' : 'Save Dealer'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.business_name || 'Dealer Detail'}
        subtitle={selected ? `${selected.dealer_code} • ${selected.city}` : ''}
      >
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E6E8EB] bg-[#F5F6F7] p-3 text-xs">
              <div>
                <span className="text-[#68717D]">Contact</span>
                <p className="font-semibold">{selected.contact_name} ({selected.phone})</p>
              </div>
              <div>
                <span className="text-[#68717D]">GSTIN</span>
                <p className="font-semibold">{selected.gstin || 'Not provided'}</p>
              </div>
              <div>
                <span className="text-[#68717D]">Manually Maintained Balance</span>
                <p className="font-semibold">{formatINR(selected.manual_balance)}</p>
              </div>
              <div>
                <span className="text-[#68717D]">Status</span>
                <div className="mt-0.5"><StatusBadge status={selected.status} /></div>
              </div>
            </div>
            <div>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#68717D]">
                Dealer Interaction Timeline
              </h4>
              <ActivityTimeline items={timelineItems} />
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
