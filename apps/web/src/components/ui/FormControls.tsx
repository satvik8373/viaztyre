import * as React from 'react';
import { cn } from '@/utils/format';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-9 w-full min-w-0 rounded-lg border border-[#D9DDE3] bg-white px-3 py-1.5 text-sm text-[#202832] placeholder:text-[#68717D]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6900] disabled:cursor-not-allowed disabled:bg-[#F5F6F7]',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[80px] w-full min-w-0 rounded-lg border border-[#D9DDE3] bg-white px-3 py-2 text-sm text-[#202832] placeholder:text-[#68717D]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6900] disabled:cursor-not-allowed disabled:bg-[#F5F6F7]',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label ref={ref} className={cn('text-xs font-medium text-[#202832]', className)} {...props} />
  ),
);
Label.displayName = 'Label';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-9 w-full min-w-0 rounded-lg border border-[#D9DDE3] bg-white px-3 py-1.5 text-sm text-[#202832] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6900] disabled:cursor-not-allowed disabled:bg-[#F5F6F7]',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  ),
);
Select.displayName = 'Select';
