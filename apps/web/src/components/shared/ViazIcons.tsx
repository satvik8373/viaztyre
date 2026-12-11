import * as React from 'react';

export function ViazTyreTubeIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Outer tyre tread */}
      <circle cx="10.5" cy="12.5" r="7.5" />
      <circle cx="10.5" cy="12.5" r="3.25" />
      {/* Inner butyl tube arc + valve stem */}
      <path d="M16.2 6.8a6.2 6.2 0 0 1 3.5 9.2" />
      <path d="M18.5 5.2l1.8-1.7" />
      <path d="M19.5 4.2l.8.8" />
    </svg>
  );
}
