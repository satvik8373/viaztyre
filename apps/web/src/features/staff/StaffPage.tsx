import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus, UserCheck, UserX, Eye } from 'lucide-react';
import { apiFetch } from '@/api/client';
import { PageHeader } from '@/components/shared/AppShell';
import { DataTable, FilterBar, SearchInput } from '@/components/shared/DataDisplay';
import { FormDialog, DetailDrawer, ConfirmationDialog } from '@/components/shared/Dialogs';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { formatIstDateTime, formatINR } from '@/utils/format';

interface StaffMember {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  role: string;
  manager_id: string | null;
  manager_name: string | null;
  territory_id: string | null;
  territory_name: string | null;
  is_active: number;
  work_window_start: string;
  work_window_end: string;
}

export function StaffPage() {
  const qc = useQueryClient();
  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<StaffMember | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = React.useState<StaffMember | null>(null);

  const [form, setForm] = React.useState({
    employee_code: '',
    full_name: '',
    email: '',
    phone: '',
    role: 'staff',
    territory_id: '',
    manager_id: '',
    password: 'Viaz@2026',
  });

  const { data: staffRes, isLoading, error, refetch } = useQuery({
    queryKey: ['staff', search, roleFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('search', search);
      if (roleFilter) p.set('role', roleFilter);
      return apiFetch<{ data: StaffMember[] }>(`/staff?${p.toString()}`);
    },
  });

  const { data: territories } = useQuery({
    queryKey: ['territories'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/territories'),
  });

  const { data: profileRes } = useQuery({
    queryKey: ['staff-profile', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiFetch<{ data: any }>(`/staff/${selectedId}`),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        territory_id: form.territory_id || null,
        manager_id: form.manager_id || null,
      };
      if (editing) {
        return apiFetch(`/staff/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      return apiFetch('/staff', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['staff'] });
      setDialogOpen(false);
      setEditing(null);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (member: StaffMember) =>
      apiFetch(`/staff/${member.id}/${member.is_active ? 'deactivate' : 'reactivate'}`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['staff'] });
      setToggleTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      employee_code: `VT-${Math.floor(110 + Math.random() * 880)}`,
      full_name: '',
      email: '',
      phone: '',
      role: 'staff',
      territory_id: '',
      manager_id: '',
      password: 'Viaz@2026',
    });
    setDialogOpen(true);
  };

  const openEdit = (m: StaffMember) => {
    setEditing(m);
    setForm({
      employee_code: m.employee_code,
      full_name: m.full_name,
      email: m.email,
      phone: m.phone,
      role: m.role,
      territory_id: m.territory_id || '',
      manager_id: m.manager_id || '',
      password: '',
    });
    setDialogOpen(true);
  };

  const columns: ColumnDef<StaffMember>[] = [
    { accessorKey: 'employee_code', header: 'Code' },
    {
      accessorKey: 'full_name',
      header: 'Name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-[#202832]">{row.original.full_name}</p>
          <p className="text-xs text-[#68717D]">{row.original.email}</p>
        </div>
      ),
    },
    { accessorKey: 'phone', header: 'Phone' },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: ({ row }) => <span className="capitalize">{row.original.role}</span>,
    },
    { accessorKey: 'territory_name', header: 'Territory', cell: ({ row }) => row.original.territory_name || '—' },
    { accessorKey: 'manager_name', header: 'Reporting To', cell: ({ row }) => row.original.manager_name || '—' },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="sm" onClick={() => setSelectedId(row.original.id)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setToggleTarget(row.original)}
            title={row.original.is_active ? 'Deactivate' : 'Reactivate'}
          >
            {row.original.is_active ? (
              <UserX className="h-3.5 w-3.5 text-[#B91C1C]" />
            ) : (
              <UserCheck className="h-3.5 w-3.5 text-[#15803D]" />
            )}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff & Role Management"
        description="Manage field marketing staff, managers, accounts users, territory assignments and status."
        breadcrumbs={[{ label: 'Master Data' }, { label: 'Staff & Roles' }]}
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Staff
          </Button>
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, code, or phone..." />
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-44">
          <option value="">All Roles</option>
          <option value="owner">Owner</option>
          <option value="admin">Admin</option>
          <option value="manager">Manager</option>
          <option value="staff">Marketing Staff</option>
          <option value="accounts">Accounts</option>
        </Select>
      </FilterBar>

      <DataTable
        data={staffRes?.data ?? []}
        columns={columns}
        isLoading={isLoading}
        error={error ? (error as Error).message : null}
        onRetry={() => refetch()}
        onRowClick={(r) => setSelectedId(r.id)}
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit Staff Member' : 'Create Staff Member'}
        description="Assign role, reporting manager, and territory."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Employee Code</Label>
              <Input
                value={form.employee_code}
                onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                required
              />
            </div>
            <div>
              <Label>Role</Label>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="staff">Marketing Staff</option>
                <option value="manager">Sales Manager</option>
                <option value="accounts">Accounts</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Full Name</Label>
            <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Territory</Label>
              <Select value={form.territory_id} onChange={(e) => setForm({ ...form, territory_id: e.target.value })}>
                <option value="">Unassigned</option>
                {(territories?.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Reporting Manager</Label>
              <Select value={form.manager_id} onChange={(e) => setForm({ ...form, manager_id: e.target.value })}>
                <option value="">None</option>
                {(staffRes?.data ?? [])
                  .filter((u) => u.role === 'manager' || u.role === 'owner' || u.role === 'admin')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role})
                    </option>
                  ))}
              </Select>
            </div>
          </div>
          {!editing && (
            <div>
              <Label>Initial Password</Label>
              <Input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Staff'}
            </Button>
          </div>
        </form>
      </FormDialog>

      <DetailDrawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={profileRes?.data?.full_name || 'Staff Profile'}
        subtitle={profileRes?.data ? `${profileRes.data.employee_code} • ${profileRes.data.role}` : ''}
      >
        {profileRes?.data && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E6E8EB] bg-[#F5F6F7] p-3">
              <div>
                <span className="text-[#68717D]">Territory</span>
                <p className="font-semibold">{profileRes.data.territory_name || '—'}</p>
              </div>
              <div>
                <span className="text-[#68717D]">Work Window</span>
                <p className="font-semibold">
                  {profileRes.data.work_window_start} – {profileRes.data.work_window_end} IST
                </p>
              </div>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-[#202832]">Recent Attendance ({profileRes.data.attendance?.length ?? 0})</h4>
              <div className="space-y-1.5">
                {(profileRes.data.attendance ?? []).slice(0, 5).map((a: any) => (
                  <div key={a.id} className="flex justify-between rounded border border-[#E6E8EB] p-2">
                    <span>{a.attendance_date}</span>
                    <StatusBadge status={a.status} />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-[#202832]">Recent Orders ({profileRes.data.orders?.length ?? 0})</h4>
              <div className="space-y-1.5">
                {(profileRes.data.orders ?? []).slice(0, 5).map((o: any) => (
                  <div key={o.id} className="flex items-center justify-between rounded border border-[#E6E8EB] p-2">
                    <div>
                      <p className="font-semibold">{o.order_number}</p>
                      <p className="text-[#68717D]">{o.dealer_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{formatINR(o.grand_total)}</p>
                      <StatusBadge status={o.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-[#202832]">Recent Visits ({profileRes.data.visits?.length ?? 0})</h4>
              <div className="space-y-1.5">
                {(profileRes.data.visits ?? []).slice(0, 5).map((v: any) => (
                  <div key={v.id} className="flex justify-between rounded border border-[#E6E8EB] p-2">
                    <div>
                      <p className="font-semibold">{v.dealer_name}</p>
                      <p className="text-[#68717D]">{formatIstDateTime(v.check_in_at)}</p>
                    </div>
                    <StatusBadge status={v.outcome || v.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </DetailDrawer>

      <ConfirmationDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(o) => !o && setToggleTarget(null)}
        title={toggleTarget?.is_active ? 'Deactivate Staff Account' : 'Reactivate Staff Account'}
        description={
          toggleTarget?.is_active
            ? `Deactivating ${toggleTarget.full_name} will revoke active sessions and block login while preserving historical records.`
            : `Reactivate ${toggleTarget?.full_name} to restore login access.`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        variant={toggleTarget?.is_active ? 'danger' : 'success'}
        loading={toggleActiveMutation.isPending}
        onConfirm={() => { if (toggleTarget) toggleActiveMutation.mutate(toggleTarget); }}
      />
    </div>
  );
}
