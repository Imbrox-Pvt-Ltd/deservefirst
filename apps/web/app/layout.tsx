/**
 * Web · app/layout.tsx
 * The root document. Deliberately thin: the admin shell lives under
 * /store/[handle] because it needs an active store, and screens outside a store
 * (the picker, auth) must not render store chrome.
 * Layer: web.
 */

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { colorSchemeBootScript } from '@deservefirst/ui';

import '@deservefirst/ui/styles.css';

import { Providers } from './providers';

export const metadata: Metadata = {
  title: branding.platformName,
  description: 'Commerce platform admin',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/**
         * Runs before the first paint, so a dark-mode session never flashes
         * white. The server cannot do this: the preference and the OS setting
         * are both only readable in the browser, so server-rendered markup is
         * always light-themed and the correction has to happen here, ahead of
         * paint, rather than after React mounts.
         *
         * `suppressHydrationWarning` because this script's whole job is to
         * change the <html> class list before React looks at it.
         */}
        <script dangerouslySetInnerHTML={{ __html: colorSchemeBootScript() }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
