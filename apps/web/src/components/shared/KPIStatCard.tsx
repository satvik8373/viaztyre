import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { LiveIndicator } from './StatusBadge';
import { cn } from '@/utils/format';

export function KPIStatCard({
  label,
  value,
  subtext,
  badge,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'orange' | 'success' | 'warning' | 'danger';
}) {
  const iconColor = tone === 'orange' ? 'text-[#FF6900]' : 'text-[#202832]';
  const indicatorTone =
    tone === 'orange' ? 'orange' : tone === 'success' ? 'success' : tone === 'danger' ? 'danger' : 'neutral';

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-[#68717D]">{label}</p>
          {icon && (
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]',
                iconColor,
              )}
            >
              {icon}
            </div>
          )}
        </div>
        <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-[#202832]">{value}</p>
        {(subtext || badge) && (
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
            <span className="truncate text-[11px] text-[#68717D]">{subtext}</span>
            {badge && <LiveIndicator label={badge} tone={indicatorTone} />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ChartCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="bg-[#F8FAFC]">
        <div>
          <CardTitle>{title}</CardTitle>
          {subtitle && <p className="mt-0.5 text-xs text-[#68717D]">{subtitle}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
