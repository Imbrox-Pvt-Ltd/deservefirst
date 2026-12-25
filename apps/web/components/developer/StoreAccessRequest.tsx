'use client';

/**
 * Web · components/developer/StoreAccessRequest.tsx
 * Asking a client for a way into their store: which store, and to do what.
 *
 * It sends a question. Somebody who runs that store answers it in their own
 * settings, and may give less than was asked for.
 * Layer: web.
 */

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { PARTNER_ALWAYS, developerPaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, Card, InlineStack, Page, Text, TextField, toast, useTranslate } from '@deservefirst/ui';

import { askForStore } from '../../app/actions/developer';
import { attempt } from '../../lib/content-attempt';
import type { PermissionDto } from '../../lib/types';
import { useUnsavedChanges } from '../platform/UnsavedGuard';
import { useFormWork } from '../platform/use-form-work';
import { PermissionTree } from '../staff/PermissionTree';

export function StoreAccessRequest({ orgId, permissions }: {
  readonly orgId: string;
  readonly permissions: readonly PermissionDto[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const [store, setStore] = useState('');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [pending, work] = useFormWork((text) => setError({ text }));
  /** What there is to choose; opening the admin comes with each of them. */
  const all = useMemo(() => permissions.map(({ key }) => key).filter((key) => key !== PARTNER_ALWAYS), [permissions]);
  useUnsavedChanges(!pending && (store.trim() !== '' || chosen.length > 0));
  const ready = store.trim() !== '' && chosen.length > 0 && !pending;

  const ask = () => {
    if (!ready) return;
    work(async () => {
      setError(null);
      const result = await attempt(() => askForStore(orgId, store.trim(), [PARTNER_ALWAYS, ...chosen]));
      if (!result.ok) {
        const field = result.field === 'storeHandle' ? 'store' : undefined;
        setError({ field, text: t(result.reason ?? 'state.actionFailed', result.params) });
        return;
      }
      toast(t('storeRequest.sent'));
      router.push(developerPaths.stores(orgId));
      router.refresh();
    });
  };

  return (
    <Page
      fullWidth
      title={t('storeRequest.title')}
      backAction={{ content: t('nav.developer.stores'), url: developerPaths.stores(orgId) }}
      primaryAction={{ content: t('storeRequest.title'), disabled: !ready, loading: pending, onAction: ask }}
    >
      <form
        className="dfd-column"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          ask();
        }}
      >
        <BlockStack gap="400">
          {error && !error.field ? <Banner tone="critical">{error.text}</Banner> : null}
          <Card>
            <TextField
              label={t('storeRequest.store')}
              value={store}
              onChange={setStore}
              autoComplete="off"
              disabled={pending}
              helpText={t('storeRequest.store.help')}
              error={error?.field ? error.text : undefined}
            />
          </Card>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <BlockStack gap="100">
                  <Text as="h2" variant="headingSm">{t('storeRequest.permissions')}</Text>
                  <Text as="p" tone="subdued">{t('storeRequest.permissions.body')}</Text>
                </BlockStack>
                <Button disabled={pending} onClick={() => setChosen(chosen.length === all.length ? [] : all)}>
                  {t(chosen.length === all.length ? 'storeRequest.none' : 'storeRequest.all')}
                </Button>
              </InlineStack>
              <PermissionTree
                overview={{ roles: [], grantable: permissions, holding: all }}
                saved={[]}
                value={[PARTNER_ALWAYS, ...chosen]}
                always={PARTNER_ALWAYS}
                disabled={pending}
                onChange={(next) => setChosen(next.filter((key) => key !== PARTNER_ALWAYS))}
              />
            </BlockStack>
          </Card>
          <button type="submit" hidden />
        </BlockStack>
      </form>
    </Page>
  );
}
