'use client';

/**
 * Web · components/OpenedElsewhere.tsx
 * The line above a page whose store is no longer the open one.
 *
 * Nothing is switched by itself: the other tab may have unsaved work too. Going
 * back opens this page's store and draws the page again in place, so what was
 * typed stays in its fields. A refusal is said here.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Banner, Text, useTranslate } from '@deservefirst/ui';

import { chooseStore } from '../app/actions/auth';
import type { AuthRefusal } from '../lib/auth-call';

export function OpenedElsewhere({ store }: { readonly store: { readonly id: string; readonly name: string } }) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refused, setRefused] = useState<AuthRefusal | null>(null);
  const back = () => startTransition(async () => {
    const answer = await chooseStore(store.id).catch((): AuthRefusal => ({ ok: false, error: 'error.unreachable', retry: true }));
    if (!answer.ok) return setRefused(answer);
    setRefused(null);
    router.refresh();
  });

  return (
    <div role="status" style={{ padding: '16px 20px 0' }}>
      <Banner
        tone="warning"
        title={t('session.elsewhere.title')}
        action={{ content: t(pending ? 'platform.retrying' : 'session.elsewhere.back', { store: store.name }), onAction: back }}
      >
        {t('session.elsewhere.body', { store: store.name })}
        {refused ? <Text as="p">{t(refused.error, refused.params)}</Text> : null}
      </Banner>
    </div>
  );
}
