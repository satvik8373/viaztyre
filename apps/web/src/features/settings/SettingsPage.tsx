import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { LoadingSkeleton } from '@/components/shared/FeedbackStates';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, Label, Textarea } from '@/components/ui/FormControls';

export function SettingsPage() {
  const qc = useQueryClient();
  const [form, setForm] = React.useState<Record<string, any>>({});
  const [savedMsg, setSavedMsg] = React.useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: Record<string, any> }>('/settings'),
  });

  React.useEffect(() => {
    if (data?.data) setForm(data.data);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => apiFetch('/settings', { method: 'PATCH', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 3000);
    },
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="System Settings"
        description="Configure company profile, duty hours, GPS retention policy, tax and approval rules."
        breadcrumbs={[{ label: 'Intelligence & Admin' }, { label: 'Settings' }]}
        actions={
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            <Save className="h-4 w-4" /> {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
          </Button>
        }
      />

      {savedMsg && (
        <div className="rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#15803D]">
          Settings saved and audit logged.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Company Profile</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Company Name</Label>
              <Input value={form.company_name || ''} onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
            </div>
            <div>
              <Label>Registered Address</Label>
              <Textarea value={form.company_address || ''} onChange={(e) => setForm({ ...form, company_address: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={form.company_phone || ''} onChange={(e) => setForm({ ...form, company_phone: e.target.value })} />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={form.company_email || ''} onChange={(e) => setForm({ ...form, company_email: e.target.value })} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Work Window & GPS Policy</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Work Window Start (IST)</Label>
                <Input type="time" value={form.work_window_start || '09:00'} onChange={(e) => setForm({ ...form, work_window_start: e.target.value })} />
              </div>
              <div>
                <Label>Work Window End (IST)</Label>
                <Input type="time" value={form.work_window_end || '19:30'} onChange={(e) => setForm({ ...form, work_window_end: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Ping Interval (sec)</Label>
                <Input type="number" value={form.gps_ping_interval_seconds || 180} onChange={(e) => setForm({ ...form, gps_ping_interval_seconds: Number(e.target.value) })} />
              </div>
              <div>
                <Label>Low Acc Threshold (m)</Label>
                <Input type="number" value={form.gps_low_accuracy_threshold_m || 100} onChange={(e) => setForm({ ...form, gps_low_accuracy_threshold_m: Number(e.target.value) })} />
              </div>
              <div>
                <Label>Retention (days)</Label>
                <Input type="number" value={form.gps_retention_days || 180} onChange={(e) => setForm({ ...form, gps_retention_days: Number(e.target.value) })} />
              </div>
            </div>
            <div>
              <Label>Staff Privacy Notice</Label>
              <Textarea value={form.privacy_notice || ''} onChange={(e) => setForm({ ...form, privacy_notice: e.target.value })} />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
