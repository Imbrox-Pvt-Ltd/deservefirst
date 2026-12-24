'use client';

/**
 * Web · components/StandaloneMain.tsx
 * What a frame gives a screen, for the screens that stand in none: the main
 * region, a tab title, and one column for the heading and what is under it.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { themeMeta, useTranslate, useWindowTitle } from '@deservefirst/ui';

export function StandaloneMain({ titleKey, children }: { readonly titleKey: string; readonly children: ReactNode }) {
  useWindowTitle(useTranslate()(titleKey), { brand: themeMeta.platformName });
  return <main className="df-alone">{children}</main>;
}
