import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus, Check, X, Ban, Trash2, Eye } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar } from '@/components/shared/DataDisplay';
import { FormDialog, DetailDrawer, ConfirmationDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { formatINR, formatIstDate } from '@/utils/format';

export function OrdersPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [actionTarget, setActionTarget] = React.useState<{ id: string; action: 'approve' | 'reject' | 'cancel' } | null>(null);

  const [dealerId, setDealerId] = React.useState('');
  const [referenceNo, setReferenceNo] = React.useState('');
  const [lines, setLines] = React.useState<Array<{ product_id: string; quantity: number; discount_amount: number }>>([
    { product_id: '', quantity: 10, discount_amount: 0 },
  ]);

  const { data: ordersRes, isLoading, error, refetch } = useQuery({
    queryKey: ['orders', statusFilter],
    queryFn: () => apiFetch<{ data: any[] }>(`/orders${statusFilter ? `?status=${statusFilter}` : ''}`),
  });

  const { data: dealersRes } = useQuery({
    queryKey: ['dealers', 'active'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; business_name: string }> }>('/dealers?status=active'),
  });

  const { data: productsRes } = useQuery({
    queryKey: ['products', 'active'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string; tyre_size: string; base_rate: number; gst_rate: number }> }>('/products?activeOnly=true'),
  });

  const { data: orderDetail } = useQuery({
    queryKey: ['order-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiFetch<{ data: any }>(`/orders/${selectedId}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          dealer_id: dealerId,
          reference_no: referenceNo || null,
          items: lines.filter((l) => l.product_id),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      setCreateOpen(false);
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: 'approve' | 'reject' | 'cancel'; reason?: string }) =>
      apiFetch(`/orders/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['order-detail'] });
      setActionTarget(null);
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: 'order_number', header: 'Order #', cell: ({ row }) => <span className="font-semibold">{row.original.order_number}</span> },
    { accessorKey: 'order_date', header: 'Date', cell: ({ row }) => formatIstDate(row.original.order_date) },
    { accessorKey: 'dealer_name', header: 'Dealer' },
    { accessorKey: 'staff_name', header: 'Staff' },
    { accessorKey: 'grand_total', header: 'Total (incl. GST)', cell: ({ row }) => <span className="font-semibold">{formatINR(row.original.grand_total)}</span> },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="sm" onClick={() => setSelectedId(row.original.id)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {row.original.status === 'submitted' && (
            <>
              <Button variant="success" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'approve' })}>
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button variant="danger" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'reject' })}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          {row.original.status === 'approved' && (
            <Button variant="outline" size="sm" onClick={() => setActionTarget({ id: row.original.id, action: 'cancel' })}>
              <Ban className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales Orders"
        description="Multi-line tyre & tube orders with server-side GST calculation, idempotency and approval audit."
        breadcrumbs={[{ label: 'Commercial' }, { label: 'Orders' }]}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> New Order
          </Button>
        }
      />

      <FilterBar>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="">All Statuses</option>
          <option value="submitted">Submitted (Pending)</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </Select>
      </FilterBar>

      <DataTable
        data={ordersRes?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        onRowClick={(r) => setSelectedId(r.id)}
      />

      <FormDialog open={createOpen} onOpenChange={setCreateOpen} title="Create Sales Order" maxWidthClass="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Dealer</Label>
              <Select value={dealerId} onChange={(e) => setDealerId(e.target.value)} required>
                <option value="">Select Active Dealer</option>
                {(dealersRes?.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.business_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>PO / Reference Number</Label>
              <Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="Optional" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Order Line Items</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLines([...lines, { product_id: '', quantity: 10, discount_amount: 0 }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add Product
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <div className="col-span-6">
                  <Select
                    value={line.product_id}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].product_id = e.target.value;
                      setLines(next);
                    }}
                    required
                  >
                    <option value="">Select Product</option>
                    {(productsRes?.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.tyre_size}) — {formatINR(p.base_rate)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-span-2">
                  <Input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].quantity = Number(e.target.value);
                      setLines(next);
                    }}
                    placeholder="Qty"
                    required
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min={0}
                    value={line.discount_amount}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].discount_amount = Number(e.target.value);
                      setLines(next);
                    }}
                    placeholder="Disc ₹"
                  />
                </div>
                <div className="col-span-1">
                  {lines.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" onClick={() => setLines(lines.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-4 w-4 text-[#B91C1C]" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Submitting...' : 'Submit Order'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <DetailDrawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={orderDetail?.data?.order_number || 'Order Details'}
        subtitle={orderDetail?.data ? `${orderDetail.data.dealer_name} • ${orderDetail.data.staff_name}` : ''}
      >
        {orderDetail?.data && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-[#E6E8EB] bg-[#F5F6F7] p-3">
              <div>
                <p className="text-[#68717D]">Status</p>
                <div className="mt-1"><StatusBadge status={orderDetail.data.status} /></div>
              </div>
              <div className="text-right">
                <p className="text-[#68717D]">Grand Total</p>
                <p className="text-lg font-bold text-[#202832]">{formatINR(orderDetail.data.grand_total)}</p>
              </div>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#202832]">Line Items</h4>
              {(orderDetail.data.items ?? []).map((it: any) => (
                <div key={it.id} className="flex justify-between rounded border border-[#E6E8EB] p-2.5">
                  <div>
                    <p className="font-semibold">{it.product_name} ({it.tyre_size})</p>
                    <p className="text-[#68717D]">{it.quantity} {it.unit} × {formatINR(it.unit_rate)} (GST {it.tax_rate}%)</p>
                  </div>
                  <p className="font-semibold">{formatINR(it.line_total)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </DetailDrawer>

      <ConfirmationDialog
        open={Boolean(actionTarget)}
        onOpenChange={(o) => !o && setActionTarget(null)}
        title={`Confirm Order ${actionTarget?.action?.toUpperCase()}`}
        description="This action updates order status and creates an immutable audit record."
        confirmLabel={actionTarget?.action === 'approve' ? 'Approve Order' : 'Confirm'}
        variant={actionTarget?.action === 'approve' ? 'success' : 'danger'}
        requireReason={actionTarget?.action !== 'approve'}
        onConfirm={(reason) => { if (actionTarget) actionMutation.mutate({ ...actionTarget, reason }); }}
      />
    </div>
  );
}
