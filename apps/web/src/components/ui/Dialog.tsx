import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/utils/format';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  ...props
}: DialogPrimitive.DialogContentProps & { title?: string; description?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#202832]/60" />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 max-h-[88dvh] w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-2xl focus:outline-none sm:p-6',
          className,
        )}
        {...props}
      >
        {(title || description) && (
          <div className="mb-4 border-b border-[#E6E8EB] pb-3 pr-8">
            {title && (
              <DialogPrimitive.Title className="text-base font-semibold text-[#202832]">
                {title}
              </DialogPrimitive.Title>
            )}
            {description && (
              <DialogPrimitive.Description className="mt-1 text-xs text-[#68717D]">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
        )}
        <DialogPrimitive.Close
          className="absolute right-4 top-4 rounded-md p-1.5 text-[#68717D] hover:bg-[#F5F6F7] hover:text-[#202832] focus:outline-none focus:ring-2 focus:ring-[#F47721]"
          aria-label="Close"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </DialogPrimitive.Close>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
