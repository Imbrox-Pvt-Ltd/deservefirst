/**
 * Web · app/layout.tsx
 * The root document. Deliberately thin: the admin shell lives under
 * /store/[handle] because it needs an active store, and screens outside a store
 * (the picker, auth) must not render store chrome.
 * Layer: web.
 */

import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { colorSchemeBootScript } from '@deservefirst/ui';

import '@deservefirst/ui/styles.css';

import { Providers } from './providers';
import { readSession } from '../lib/stores';
import { browserLocale } from '../lib/unreachable';

export const metadata: Metadata = {
  title: branding.platformName,
  description: 'Commerce platform admin',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  /**
   * The signed-in person's locale, read once at the root.
   *
   * Read here rather than per screen so a component never has to know how to
   * find it — and `en` when nobody is signed in, which is the sign-in screen's
   * only sensible answer. When nobody could say who this is, the browser's
   * language is the best there is for the sentence that explains it.
   */
  const read = await readSession();
  const locale =
    read.kind === 'session'
      ? (read.session.locale ?? 'en')
      : read.kind === 'failed'
        ? browserLocale((await headers()).get('accept-language'))
        : 'en';

  return (
    <html lang={locale} suppressHydrationWarning>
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
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
