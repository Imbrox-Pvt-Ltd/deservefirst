'use client';

/**
 * UI · kit/ResourceList.tsx
 * A list of things, when a table would be too much.
 *
 * The difference from IndexTable is not size, it is SHAPE: a table compares
 * rows across shared columns, a resource list shows items that each read as a
 * small block. Picking a partner is the second kind — there are no columns to
 * line up, only names to recognise.
 *
 * A real `<ul>`, so a screen reader says "list, 4 items" and can jump between
 * them. A stack of divs is a stack of divs.
 * Layer: ui.
 */

import type { ReactNode } from 'react';

import { color } from '../system/colors';
import { SPACE } from '../system/scales';

export interface ResourceListProps {
  readonly resourceName?: { readonly singular: string; readonly plural: string };
  readonly children: ReactNode;
}

export function ResourceList({ resourceName, children }: ResourceListProps) {
  return (
    <ul
      aria-label={resourceName?.plural}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {children}
    </ul>
  );
}

export interface ResourceItemProps {
  readonly id: string;
  readonly onClick?: () => void;
  readonly url?: string;
  /** Names the item for assistive technology when the content is not enough. */
  readonly accessibilityLabel?: string;
  readonly children: ReactNode;
}

export function ResourceItem({ onClick, url, accessibilityLabel, children }: ResourceItemProps) {
  const inner = {
    display: 'block',
    width: '100%',
    padding: SPACE['400'],
    textAlign: 'start' as const,
    background: 'transparent',
    border: 0,
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    textDecoration: 'none',
  };

  return (
    <li style={{ borderBlockEnd: `1px solid ${color('border')}` }}>
      {url ? (
        <a href={url} aria-label={accessibilityLabel} style={inner}>
          {children}
        </a>
      ) : onClick ? (
        <button type="button" onClick={onClick} aria-label={accessibilityLabel} style={inner}>
          {children}
        </button>
      ) : (
        <div style={{ ...inner, cursor: 'default' }}>{children}</div>
      )}
    </li>
  );
}
