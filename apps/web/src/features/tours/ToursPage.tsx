import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { FilterBar } from '@/components/shared/DataDisplay';
import { FormDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { LoadingSkeleton, EmptyState } from '@/components/shared/FeedbackStates';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { getTodayIst } from '@/utils/format';

export function ToursPage() {
  const qc = useQueryClient();
  const [date, setDate] = React.useState(getTodayIst());
  const [open, setOpen] = React.useState(false);
  const [staffId, setStaffId] = React.useState('');
  const [planDate, setPlanDate] = React.useState(getTodayIst());
  const [notes, setNotes] = React.useState('');
  const [items, setItems] = React.useState<Array<{ dealer_id: string; purpose: string }>>([
    { dealer_id: '', purpose: 'Routine dealer visit & order booking' },
  ]);

  const { data: toursRes, isLoading } = useQuery({
    queryKey: ['tours', date],
    queryFn: () => apiFetch<{ data: any[] }>(`/tour-plans${date ? `?date=${date}` : ''}`),
  });

  const { data: staffRes } = useQuery({
    queryKey: ['staff', 'field'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; full_name: string }> }>('/staff?role=staff'),
  });

  const { data: dealersRes } = useQuery({
    queryKey: ['dealers', 'active'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; business_name: string; city: string }> }>('/dealers?status=active'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/tour-plans', {
        method: 'POST',
        body: JSON.stringify({
          plan_date: planDate,
          staff_id: staffId,
          notes,
          items: items
            .filter((i) => i.dealer_id)
            .map((i, idx) => ({ dealer_id: i.dealer_id, sequence_no: idx + 1, purpose: i.purpose })),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tours'] });
      setOpen(false);
    },
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/tour-plans/${id}/assign`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tours'] }),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tour Planning"
        description="Assign daily dealer visit sequences to marketing staff and review proposed plans."
        breadcrumbs={[{ label: 'Field Operations' }, { label: 'Tour Planning' }]}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Create Tour Plan
          </Button>
        }
      />

      <FilterBar>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#68717D]">Plan Date:</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Button variant="ghost" size="sm" onClick={() => setDate('')}>
            Show All Dates
          </Button>
        </div>
      </FilterBar>

      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !(toursRes?.data ?? []).length ? (
        <EmptyState title="No tour plans for this date" description="Create a tour plan or clear the date filter." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(toursRes?.data ?? []).map((plan) => (
            <Card key={plan.id}>
              <CardHeader>
                <div>
                  <CardTitle>{plan.staff_name} — {plan.plan_date}</CardTitle>
                  <p className="text-xs text-[#68717D]">{plan.territory_name || 'Unassigned'} • {plan.items?.length ?? 0} stops</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={plan.status} />
                  {plan.status !== 'published' && (
                    <Button size="sm" onClick={() => publishMutation.mutate(plan.id)}>
                      <Send className="h-3.5 w-3.5" /> Publish
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {(plan.items ?? []).map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between rounded-md border border-[#E6E8EB] p-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#202832]">
                        #{item.sequence_no} {item.dealer_name} ({item.city})
                      </p>
                      <p className="text-[#68717D]">{item.purpose}</p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDialog open={open} onOpenChange={setOpen} title="Create Tour Plan" maxWidthClass="max-w-xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Staff Member</Label>
              <Select value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
                <option value="">Select Staff</option>
                {(staffRes?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Plan Date</Label>
              <Input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} required />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Route focus or instructions..." />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Dealer Sequence</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItems([...items, { dealer_id: '', purpose: 'Order & collection follow-up' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add Stop
              </Button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 text-xs font-semibold text-[#68717D]">#{idx + 1}</span>
                <Select
                  value={it.dealer_id}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx].dealer_id = e.target.value;
                    setItems(next);
                  }}
                  required
                >
                  <option value="">Select Dealer</option>
                  {(dealersRes?.data ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.business_name} ({d.city})
                    </option>
                  ))}
                </Select>
                <Input
                  value={it.purpose}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx].purpose = e.target.value;
                    setItems(next);
                  }}
                  placeholder="Purpose"
                  required
                />
                {items.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setItems(items.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-[#B91C1C]" />
                  </Button>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Publishing...' : 'Save & Publish Plan'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
