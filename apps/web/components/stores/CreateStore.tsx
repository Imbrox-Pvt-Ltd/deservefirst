'use client';

/**
 * Web · components/stores/CreateStore.tsx
 * Opening a store.
 *
 * Everything here is OPTIONAL. A required field between somebody and the
 * product they just signed up for is a field that loses them. "I'll do this
 * later" creates the store with a default name and opens its home.
 *
 * The address is generated rather than asked for — see lib/store-handle.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { storePaths } from '@deservefirst/contracts';
import { AuthShell, Banner, BlockStack, Button, InlineGrid, Link, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { LogOutNote } from '../auth/LogOutNote';
import { createStore } from '../../app/actions/stores';
import { generateStoreHandle } from '../../lib/store-handle';

const BRAND = themeMeta.platformName;

/**
 * What can be done first, and the screen that does it.
 *
 * The answer opens that screen and nothing else. It is not stored, so the words
 * around it do not say it is. Publishing comes first; selling is offered only
 * where a new store would have the catalog.
 */
const STARTS = [
  { id: 'post', module: 'content', open: (handle: string) => storePaths.articleNew(handle) },
  { id: 'page', module: 'content', open: (handle: string) => storePaths.pageNew(handle) },
  { id: 'design', module: 'storefront', open: (handle: string) => storePaths.themes(handle) },
  { id: 'sell', module: 'catalog', open: (handle: string) => storePaths.productNew(handle) },
] as const;

export function CreateStore({
  modules,
}: {
  /** What the new store will have. */
  readonly modules: readonly string[];
}) {
  const router = useRouter();
  const starts = STARTS.filter((start) => modules.includes(start.module));
  const [chosen, setChosen] = useState<string | undefined>(starts[0]?.id);
  const t = useTranslate();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (first: string | undefined) => {
    setError(null);
    const storeName = name.trim() || t('store.create.defaultName');
    try {
      const result = await createStore({
        name: storeName,
        handle: generateStoreHandle(storeName),
      });
      if (!result.ok || !result.handle) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      // Through /enter, so the session is scoped on the way in.
      const start = starts.find((entry) => entry.id === first);
      const next = start ? `?returnPath=${encodeURIComponent(start.open(result.handle))}` : '';
      router.push(`/enter/${result.handle}${next}`);
      router.refresh();
    } catch {
      setError(t('error.notKnown'));
    }
  };

  const { pending, run } = useAction(submit);
  const { pending: skipping, run: skip } = useAction(submit);

  return (
    <AuthShell
      brandName={BRAND}
      showName
      title={t('store.create.title')}
      subtitle={t('store.create.private')}
      pageNote={<LogOutNote />}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(chosen);
        }}
      >
        <BlockStack gap="500">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            size="large"
            label={t('store.create.name')}
            value={name}
            onChange={setName}
            placeholder={t('store.create.defaultName')}
            helpText={t('store.create.name.help')}
          />

          {starts.length > 0 ? (
            <BlockStack gap="200">
              <BlockStack gap="50">
                <Text as="h2" variant="headingSm">
                  {t('auth.storeStart')}
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {t('auth.storeStart.sub')}
                </Text>
              </BlockStack>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="200">
                {starts.map((start) => (
                  <Button
                    key={start.id}
                    size="large"
                    fullWidth
                    pressed={chosen === start.id}
                    icon={chosen === start.id ? 'check' : 'plus'}
                    onClick={() => setChosen(start.id)}
                  >
                    {t(`store.start.${start.id}`)}
                  </Button>
                ))}
              </InlineGrid>
            </BlockStack>
          ) : null}

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {t('store.create.submit')}
          </Button>

          {/* Creates the store and opens its home. Skipping is not abandoning. */}
          <Text as="p" alignment="center">
            <Link onClick={() => void skip(undefined)}>
              {t(skipping ? 'store.create.creating' : 'store.create.skip')}
            </Link>
          </Text>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
