'use client';

/**
 * Web · components/account/AccountFrame.tsx
 * What stands around a person's own pages: no store, so the tab says only the
 * screen and the brand.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { StreamedContent, WindowPlaceContext, themeMeta } from '@deservefirst/ui';

const PLACE = { brand: themeMeta.platformName };

export function AccountFrame({ children }: { readonly children: ReactNode }) {
  return (
    <WindowPlaceContext value={PLACE}>
      <main className="df-account">
        <StreamedContent>{children}</StreamedContent>
      </main>
    </WindowPlaceContext>
  );
}
