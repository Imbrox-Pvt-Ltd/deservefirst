'use client';

/**
 * Web · components/EnterAgain.tsx
 * Back into the store of this address, when another one is open.
 *
 * `EnterAgain` is for a page with nothing on it yet. It leaves the page for real
 * and once; the router cannot do it from inside. `StoreNotOpened` is what comes
 * when that did not help: a button, and nothing by itself.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

import { Banner, Button, Page, Spinner, useTranslate } from '@deservefirst/ui';

import { storeEntryDecision } from '../lib/store-entry';

/**
 * Without `to`: into the store in the address bar, and back to this page.
 *
 * A tab in the background never moves the store: somebody may be typing in the
 * other one, and its next save would be refused. It waits until the person is
 * back, asks again, and goes only if that drawing still finds another store open.
 */
export function EnterAgain({ to }: { readonly to?: string }) {
  const t = useTranslate();
  const router = useRouter();
  const [asking, startAsking] = useTransition();
  const waited = useRef(false);

  useEffect(() => {
    // The answer takes this away if the store is right again, or draws it once more.
    if (asking) return undefined;
    const go = () => {
      if (document.visibilityState === 'hidden') {
        waited.current = true;
        return;
      }
      if (waited.current) {
        waited.current = false;
        startAsking(() => router.refresh());
        return;
      }
      const path = `${window.location.pathname}${window.location.search}`;
      const handle = decodeURIComponent(/^\/store\/([^/?#]+)/.exec(path)?.[1] ?? '');
      const entry = storeEntryDecision({ sessionStoreId: null, storeId: handle, handle, path });
      const url = to ?? (handle && entry.kind === 'enter' ? entry.url : null);
      if (url) window.location.replace(url);
    };
    go();
    document.addEventListener('visibilitychange', go);
    return () => document.removeEventListener('visibilitychange', go);
  }, [to, asking, router]);

  return <Spinner accessibilityLabel={t('platform.retrying')} />;
}

export function StoreNotOpened({ name, to }: { readonly name: string; readonly to: string }) {
  const t = useTranslate();
  return (
    <Page title={t('session.notOpened.title', { store: name })}>
      <Banner tone="warning">{t('session.notOpened.body')}</Banner>
      <Button variant="primary" url={to}>{t('session.notOpened.open', { store: name })}</Button>
    </Page>
  );
}
