import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar, SearchInput } from '@/components/shared/DataDisplay';
import { FormDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { formatINR } from '@/utils/format';

interface Product {
  id: string;
  product_code: string;
  name: string;
  category: string;
  tyre_size: string;
  pattern_model: string | null;
  valve_type: string | null;
  unit: string;
  base_rate: number;
  gst_rate: number;
  is_active: number;
}

export function ProductsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Product | null>(null);
  const [form, setForm] = React.useState({
    product_code: '',
    name: '',
    category: 'butyl_tube',
    tyre_size: '',
    pattern_model: '',
    valve_type: '',
    unit: 'pcs',
    base_rate: 150,
    gst_rate: 18,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['products', search, category],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (category) p.set('category', category);
      return apiFetch<{ data: Product[] }>(`/products?${p.toString()}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        base_rate: Number(form.base_rate),
        gst_rate: Number(form.gst_rate),
      };
      if (editing) {
        return apiFetch(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      return apiFetch('/products', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      setOpen(false);
      setEditing(null);
    },
  });

  const toggleActive = useMutation({
    mutationFn: (p: Product) =>
      apiFetch(`/products/${p.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !p.is_active }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });

  const columns: ColumnDef<Product>[] = [
    { accessorKey: 'product_code', header: 'Code' },
    {
      accessorKey: 'name',
      header: 'Product Name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-[#202832]">{row.original.name}</p>
          <p className="text-xs text-[#68717D]">{row.original.pattern_model || 'Standard'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'category',
      header: 'Category',
      cell: ({ row }) => <span className="capitalize">{row.original.category.replace('_', ' ')}</span>,
    },
    { accessorKey: 'tyre_size', header: 'Tyre Size' },
    { accessorKey: 'unit', header: 'Unit', cell: ({ row }) => <span className="uppercase">{row.original.unit}</span> },
    { accessorKey: 'base_rate', header: 'Base Rate', cell: ({ row }) => formatINR(row.original.base_rate) },
    { accessorKey: 'gst_rate', header: 'GST %', cell: ({ row }) => `${row.original.gst_rate}%` },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditing(row.original);
              setForm({
                product_code: row.original.product_code,
                name: row.original.name,
                category: row.original.category,
                tyre_size: row.original.tyre_size,
                pattern_model: row.original.pattern_model || '',
                valve_type: row.original.valve_type || '',
                unit: row.original.unit,
                base_rate: row.original.base_rate,
                gst_rate: row.original.gst_rate,
              });
              setOpen(true);
            }}
          >
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => toggleActive.mutate(row.original)}>
            {row.original.is_active ? 'Disable' : 'Enable'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Product & Tyre-Size Master"
        description="Viaz Tyres Limited catalogue: bicycle tyres, butyl tubes, lubricants, greases and repair kits."
        breadcrumbs={[{ label: 'Master Data' }, { label: 'Product Catalogue' }]}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setForm({
                product_code: '',
                name: '',
                category: 'butyl_tube',
                tyre_size: '',
                pattern_model: '',
                valve_type: '',
                unit: 'pcs',
                base_rate: 150,
                gst_rate: 18,
              });
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Product
          </Button>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search product, code, or tyre size..." />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-48">
          <option value="">All Categories</option>
          <option value="bicycle_tyre">Bicycle Tyres</option>
          <option value="butyl_tube">Butyl Tubes</option>
          <option value="lubricant">Lubricants</option>
          <option value="grease">Grease</option>
          <option value="repair_kit">Repair Kits</option>
        </Select>
      </FilterBar>

      <DataTable
        data={data?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
      />

      <FormDialog open={open} onOpenChange={setOpen} title={editing ? 'Edit Product' : 'Add Product'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Product Code</Label>
              <Input value={form.product_code} onChange={(e) => setForm({ ...form, product_code: e.target.value })} required />
            </div>
            <div>
              <Label>Category</Label>
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="bicycle_tyre">Bicycle Tyre</option>
                <option value="butyl_tube">Butyl Tube</option>
                <option value="lubricant">Lubricant</option>
                <option value="grease">Grease</option>
                <option value="repair_kit">Repair Kit</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Product Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Tyre Size</Label>
              <Input value={form.tyre_size} onChange={(e) => setForm({ ...form, tyre_size: e.target.value })} placeholder="26x1.95 or 100/90-17" required />
            </div>
            <div>
              <Label>Pattern / Model</Label>
              <Input value={form.pattern_model} onChange={(e) => setForm({ ...form, pattern_model: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Unit</Label>
              <Select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                <option value="nos">NOS</option>
                <option value="pcs">PCS</option>
                <option value="box">BOX</option>
                <option value="litre">LITRE</option>
                <option value="kg">KG</option>
              </Select>
            </div>
            <div>
              <Label>Base Rate (₹)</Label>
              <Input type="number" value={form.base_rate} onChange={(e) => setForm({ ...form, base_rate: Number(e.target.value) })} required />
            </div>
            <div>
              <Label>GST (%)</Label>
              <Input type="number" value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: Number(e.target.value) })} required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Product'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
