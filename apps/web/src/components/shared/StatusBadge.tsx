import { cn } from '@/utils/format';
import { Wifi, WifiOff } from 'lucide-react';

const STATUS_MAP: Record<string, { label: string; classes: string }> = {
  active: { label: 'Active', classes: 'bg-[#16A34A] text-white' },
  approved: { label: 'Approved', classes: 'bg-[#16A34A] text-white' },
  verified: { label: 'Verified', classes: 'bg-[#16A34A] text-white' },
  completed: { label: 'Completed', classes: 'bg-[#16A34A] text-white' },
  visited: { label: 'Visited', classes: 'bg-[#16A34A] text-white' },
  published: { label: 'Published', classes: 'bg-[#16A34A] text-white' },
  checked_in: { label: 'Checked In', classes: 'bg-[#16A34A] text-white' },
  submitted: { label: 'Submitted', classes: 'bg-[#D97706] text-white' },
  pending: { label: 'Pending', classes: 'bg-[#D97706] text-white' },
  pending_verification: { label: 'Pending Verification', classes: 'bg-[#D97706] text-white' },
  open: { label: 'Open', classes: 'bg-[#D97706] text-white' },
  skipped: { label: 'Skipped', classes: 'bg-[#D97706] text-white' },
  prospect: { label: 'Prospect', classes: 'bg-[#FF6900] text-white' },
  planned: { label: 'Planned', classes: 'bg-[#2563EB] text-white' },
  draft: { label: 'Draft', classes: 'bg-[#64748B] text-white' },
  checked_out: { label: 'Checked Out', classes: 'bg-[#64748B] text-white' },
  inactive: { label: 'Inactive', classes: 'bg-[#64748B] text-white' },
  rejected: { label: 'Rejected', classes: 'bg-[#DC2626] text-white' },
  cancelled: { label: 'Cancelled', classes: 'bg-[#DC2626] text-white' },
  reversed: { label: 'Reversed', classes: 'bg-[#DC2626] text-white' },
  absent: { label: 'Not Checked In', classes: 'bg-[#DC2626] text-white' },
};

export function StatusBadge({
  status,
  label,
  variant = 'rect',
  showDot = false,
}: {
  status: string;
  label?: string;
  variant?: 'rect' | 'pill';
  showDot?: boolean;
}) {
  const key = status?.toLowerCase() || 'draft';
  const entry = STATUS_MAP[key] || {
    label: status.replace(/_/g, ' '),
    classes: 'bg-[#202832] text-white',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 text-[11px] font-semibold leading-4 capitalize',
        variant === 'pill' ? 'rounded-full' : 'rounded-md',
        entry.classes,
      )}
    >
      {showDot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />}
      {label || entry.label}
    </span>
  );
}

export function CountBadge({
  count,
  tone = 'orange',
  className,
}: {
  count: number;
  tone?: 'orange' | 'danger' | 'neutral';
  className?: string;
}) {
  if (count <= 0) return null;
  const tones = {
    orange: 'bg-[#FFF3EA] text-[#C2530A] border border-[#FED7AA]',
    danger: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
    neutral: 'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]',
  };
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums',
        tones[tone],
        className,
      )}
    >
      {count}
    </span>
  );
}

export function LiveIndicator({
  label,
  tone = 'success',
}: {
  label: string;
  tone?: 'success' | 'warning' | 'orange' | 'danger' | 'neutral';
}) {
  const dotColors = {
    success: 'bg-[#16A34A]',
    warning: 'bg-[#D97706]',
    orange: 'bg-[#FF6900]',
    danger: 'bg-[#DC2626]',
    neutral: 'bg-[#64748B]',
  };
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-0.5 text-[10.5px] font-medium leading-4 text-[#475569]">
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotColors[tone])} />
      {label}
    </span>
  );
}

export function OfflineSyncIndicator({ online = true, pendingCount = 0 }: { online?: boolean; pendingCount?: number }) {
  return (
    <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#202832]">
      <span className={cn('h-1.5 w-1.5 rounded-full', online ? 'bg-[#16A34A]' : 'bg-[#DC2626]')} />
      {online ? (
        <Wifi className="h-3.5 w-3.5 text-[#68717D]" strokeWidth={1.75} />
      ) : (
        <WifiOff className="h-3.5 w-3.5 text-[#DC2626]" strokeWidth={1.75} />
      )}
      <span>{online ? 'Synced' : `Offline (${pendingCount})`}</span>
    </div>
  );
}
