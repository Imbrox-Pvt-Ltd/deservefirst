'use client';

/**
 * Web · components/BeginCreate.tsx
 * One-step create for SC-matching entities (§3.11).
 *
 * Thin CreateForm (title → save → detail) was a DF shortcut, not an approved
 * future plan. SC Add product/page lands on the full editor in one hop. We
 * mint a draft with an Untitled title and replace to the detail route so the
 * merchant edits the same surface they would after a create — without a stub
 * form in between. Client-side once-per-mount so a refresh of /new does not
 * stack drafts from a GET side-effect on the server.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Banner, BlockStack, Page, Text, useTranslate } from '@deservefirst/ui';

import { createRecord } from '../app/actions/create';
import { CREATE_FORMS } from '../lib/create-forms';

/** Kinds that use draft-on-enter rather than the thin CreateForm. */
export type BeginCreateKind = 'product' | 'page' | 'collection' | 'blog-post';

/**
 * The generated draft title, written into the merchant's own record.
 *
 * English on purpose (**B67-003**): this is data the merchant then renames, the
 * same class as `Field ${n}`. It lives under a named function so a `title:`
 * sweep does not have to exempt it.
 */
function seedDraftTitle(kind: BeginCreateKind): string {
  switch (kind) {
    case 'product':
      return 'Untitled product';
    case 'page':
      return 'Untitled page';
    case 'collection':
      return 'Untitled collection';
    case 'blog-post':
      return 'Untitled blog post';
  }
}

const DRAFT_VALUES: Readonly<Record<BeginCreateKind, (currency: string) => Record<string, string>>> = {
  product: (currency) => ({
    title: seedDraftTitle('product'),
    description: '',
    price: '0',
    currency,
  }),
  page: () => ({ title: seedDraftTitle('page'), body: '' }),
  collection: () => ({ title: seedDraftTitle('collection'), description: '' }),
  'blog-post': () => ({ title: seedDraftTitle('blog-post'), body: '' }),
};

export function BeginCreate({
  kind,
  handle,
  currency = 'USD',
}: {
  readonly kind: BeginCreateKind;
  readonly handle: string;
  readonly currency?: string;
}) {
  const spec = CREATE_FORMS[kind];
  const router = useRouter();
  const t = useTranslate();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    void (async () => {
      const result = await createRecord(kind, handle, DRAFT_VALUES[kind](currency));
      if (result.ok && result.id) {
        router.replace(spec.detailPath(handle, result.id));
        router.refresh();
        return;
      }
      setError(result.error ?? t('state.actionFailed'));
    })();
  }, [currency, handle, kind, router, spec]);

  return (
    <Page title={spec.title} backAction={{ onAction: () => router.push(spec.listPath(handle)) }}>
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : (
          <Banner tone="info" title={t('banner.create.opening')}>
            <Text as="p">
              Creating a draft so you can edit everything on one screen — the same path as Add in
              the reference admin.
            </Text>
          </Banner>
        )}
      </BlockStack>
    </Page>
  );
}
