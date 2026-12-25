'use client';

/**
 * Web · components/partners/AppIcon.tsx
 * The icon a partner gave an app, or the usual one while there is none.
 * Layer: web.
 */

import { Icon } from '@deservefirst/ui';

import { iconAddress } from '../../lib/partner-records';

/** As a picture, never as markup: in an `<img>` nothing in it can run. */
export function AppIcon({ svg, row = false }: { readonly svg: string | null; readonly row?: boolean }) {
  return (
    <span className={`dfp-appicon${row ? ' dfp-appicon--row' : ''}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {svg ? <img src={iconAddress(svg)} alt="" /> : <Icon name="apps" size={16} outline />}
    </span>
  );
}
