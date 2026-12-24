/**
 * UI · kit/Layout.tsx
 * A screen's columns.
 *
 * `Layout.Section` as a compound component, because that is how every existing
 * screen already writes it and the pairing reads correctly — a section only
 * means anything inside a layout.
 *
 * The columns wrap when there is no room for both, so a phone gets one without a
 * breakpoint. `variant="oneThird"` is the side column: in the store's admin its
 * cards become headings and thin lines, which the stylesheet does.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { SPACE } from '../system/scales';

export interface LayoutProps {
  readonly children: ReactNode;
}

export interface LayoutSectionProps {
  /** `oneThird` for a sidebar beside the main column. */
  readonly variant?: 'oneHalf' | 'oneThird' | 'fullWidth';
  readonly children: ReactNode;
}

function Section({ variant, children }: LayoutSectionProps) {
  return (
    <div
      className={variant === 'oneThird' ? 'df-layout__aside' : undefined}
      style={{
        // Beside a main column the sidebar's share of the spare width is next to
        // nothing. On a line of its own it is the only one asking, and fills it.
        flex: variant === 'oneThird' ? '1 1 276px' : variant === 'oneHalf' ? '1 1 45%' : '999 1 480px',
        minWidth: 0,
      }}
    >
      {children}
    </div>
  );
}

export function Layout({ children }: LayoutProps) {
  return (
    <div className="df-layout" style={{ display: 'flex', flexWrap: 'wrap', gap: SPACE['500'], alignItems: 'flex-start' }}>
      {children}
    </div>
  );
}

Layout.Section = Section;
