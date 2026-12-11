import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function EmptyState({
  title = 'No records found',
  description = 'Try adjusting your search or filter criteria.',
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D9DDE3] bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#202832] shadow-xs">
        <Inbox className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <h4 className="text-sm font-semibold text-[#202832]">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#68717D]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 rounded-lg border border-[#E6E8EB] bg-white p-5">
      <div className="h-4 w-48 animate-pulse rounded bg-[#E6E8EB]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 w-full animate-pulse rounded bg-[#F5F6F7]" />
      ))}
    </div>
  );
}

export function ErrorState({
  message = 'Unable to load data from server.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-6 py-10 text-center">
      <AlertTriangle className="mb-2 h-6 w-6 text-[#B91C1C]" />
      <h4 className="text-sm font-semibold text-[#B91C1C]">Something went wrong</h4>
      <p className="mt-1 max-w-md text-xs text-[#991B1B]">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      )}
    </div>
  );
}
