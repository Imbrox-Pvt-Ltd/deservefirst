'use client';

/**
 * Web · components/developer/Facts.tsx
 * Names and values side by side, as a configuration file reads, and a value
 * with the button that copies it.
 * Layer: web.
 */

import { Fragment, type ReactNode } from 'react';

import { CopyIcon } from '../CopyLink';

export function Facts({ rows }: { readonly rows: readonly (readonly [name: string, value: ReactNode])[] }) {
  return (
    <dl className="dfd-facts">
      {rows.map(([name, value]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function Copied({ value, label }: { readonly value: string; readonly label: string }) {
  return (
    <div className="dfd-copy">
      <code>{value}</code>
      <CopyIcon value={value} label={label} />
    </div>
  );
}
