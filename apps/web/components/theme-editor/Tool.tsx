'use client';

/**
 * Web · components/theme-editor/Tool.tsx
 * A small button that is only an icon. Its name is said, and shown on hover.
 * Layer: web.
 */

import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ToolProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled' | 'aria-label' | 'title'> {
  readonly label: string;
  readonly small?: boolean;
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  readonly children: ReactNode;
}

export function Tool({ label, small, disabled, pressed, className = '', onClick, children, ...rest }: ToolProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`te-tool${small ? ' te-tool--small' : ''} ${className}`.trimEnd()}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      // Not `disabled`: the keyboard would lose its place when Undo runs out.
      aria-disabled={disabled || undefined}
      onClick={(event) => (disabled ? undefined : onClick?.(event))}
    >
      {children}
    </button>
  );
}
