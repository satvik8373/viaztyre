import * as React from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, Upload } from 'lucide-react';
import { Input } from '@/components/ui/FormControls';
import { Button } from '@/components/ui/Button';
import { EmptyState, LoadingSkeleton, ErrorState } from './FeedbackStates';
import { cn } from '@/utils/format';

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68717D]" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="pl-9"
      />
    </div>
  );
}

export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_3px_rgba(16,24,40,0.04)]', className)}>
      {children}
    </div>
  );
}

export function DateRangePicker({
  from,
  to,
  onFromChange,
  onToChange,
}: {
  from: string;
  to: string;
  onFromChange: (val: string) => void;
  onToChange: (val: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input type="date" value={from} onChange={(e) => onFromChange(e.target.value)} className="w-36" />
      <span className="text-xs text-[#68717D]">to</span>
      <Input type="date" value={to} onChange={(e) => onToChange(e.target.value)} className="w-36" />
    </div>
  );
}

export function ExportMenu({ onExportCsv, label = 'Export CSV' }: { onExportCsv: () => void; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onExportCsv}>
      <Download className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}

export function FileUploader({
  accept = '.csv',
  label = 'Upload CSV',
  onFileSelected,
}: {
  accept?: string;
  label?: string;
  onFileSelected: (file: File) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileSelected(f);
          e.target.value = '';
        }}
      />
      <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
        <Upload className="h-3.5 w-3.5" />
        {label}
      </Button>
    </>
  );
}

export function Pagination({
  pageIndex,
  pageCount,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
  totalRows,
}: {
  pageIndex: number;
  pageCount: number;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  totalRows: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E8EB] px-4 py-3 text-xs text-[#68717D]">
      <span>
        Page {pageIndex + 1} of {Math.max(1, pageCount)} ({totalRows} records)
      </span>
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="sm" onClick={onPrevious} disabled={!canPrevious}>
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} /> Prev
        </Button>
        <Button variant="outline" size="sm" onClick={onNext} disabled={!canNext}>
          Next <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}

export function DataTable<TData>({
  data,
  columns,
  isLoading,
  error,
  onRetry,
  emptyTitle,
  emptyDescription,
  onRowClick,
  pageSize = 12,
}: {
  data: TData[];
  columns: ColumnDef<TData, any>[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: TData) => void;
  pageSize?: number;
}) {
  const [sorting, setSorting] = React.useState<SortingState>([]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!data.length) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  return (
    <div className="space-y-3">
      {/* Mobile-first stacked card list (visible < 768px) */}
      <div className="space-y-3 md:hidden">
        {table.getRowModel().rows.map((row) => (
          <div
            key={row.id}
            onClick={() => onRowClick?.(row.original)}
            className={cn(
              'rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_3px_rgba(16,24,40,0.04)]',
              onRowClick && 'cursor-pointer active:bg-[#F8FAFC]',
            )}
          >
            <div className="space-y-2.5">
              {row.getVisibleCells().map((cell) => {
                const header = cell.column.columnDef.header;
                const headerText = typeof header === 'string' ? header : cell.column.id;
                return (
                  <div key={cell.id} className="flex items-start justify-between gap-3 border-b border-[#F1F5F9] pb-2 last:border-b-0 last:pb-0">
                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[#68717D]">
                      {headerText}
                    </span>
                    <div className="text-right text-sm text-[#202832]">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <Pagination
            pageIndex={table.getState().pagination.pageIndex}
            pageCount={table.getPageCount()}
            canPrevious={table.getCanPreviousPage()}
            canNext={table.getCanNextPage()}
            onPrevious={() => table.previousPage()}
            onNext={() => table.nextPage()}
            totalRows={data.length}
          />
        </div>
      </div>

      {/* Desktop & Tablet Data Table (visible >= 768px) */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.04)] md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#68717D]">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id} className="whitespace-nowrap px-4 py-3.5">
                      {header.isPlaceholder ? null : (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-[#202832]"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {header.column.getCanSort() && <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" strokeWidth={1.75} />}
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] bg-white">
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => onRowClick?.(row.original)}
                  className={cn(
                    'transition-colors hover:bg-[#F8FAFC]',
                    onRowClick && 'cursor-pointer',
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3.5 text-sm tabular-nums text-[#202832]">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          pageIndex={table.getState().pagination.pageIndex}
          pageCount={table.getPageCount()}
          canPrevious={table.getCanPreviousPage()}
          canNext={table.getCanNextPage()}
          onPrevious={() => table.previousPage()}
          onNext={() => table.nextPage()}
          totalRows={data.length}
        />
      </div>
    </div>
  );
}
