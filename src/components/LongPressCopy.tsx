import React from 'react';

interface LongPressCopyProps {
  text?: string;
  className?: string;
  children: React.ReactNode;
}

export function LongPressCopy({ className = '', children }: LongPressCopyProps) {
  return (
    <span
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      className={`select-none [-webkit-touch-callout:none] ${className}`}
    >
      {children}
    </span>
  );
}
