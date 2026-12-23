'use client';

/**
 * Web · components/CatalogCreate.tsx
 * Naming a catalog.
 *
 * Two fields, because two is what the product actually stores. A form asking
 * for buyers and prices would be asking for things nothing keeps — the catalog
 * ITEMS model is not built, and the screen says so rather than collecting data
 * into a void (R5).
 *
 * The handle is not asked for. It is derived from the name on the server and
 * fixed from then on, so a partner naming a catalog never has to think about
 * URLs and a later rename cannot repoint what already refers to it.
 * Layer: web.
 */

import { Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, TextField, useTranslate } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { createCatalog } from '../app/actions/catalogs';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export function CatalogCreate({ orgId }: { orgId: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  useUnsavedChanges(name !== '' || description !== '');

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await createCatalog(orgId, { name, description });
      if (!result.ok || !result.data) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      // Straight to the thing that was just made, which is where somebody who
      // pressed "create" expects to end up.
      router.push(developerPaths.catalog(orgId, result.data.id));
    });
  };

  return (
    <Page
      title={t('page.createCatalog')}
      narrowWidth
      backAction={{ content: 'Catalogs', url: developerPaths.catalogs(orgId) }}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.actionFailed')}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <Box padding="200">
            <BlockStack gap="400">
              <TextField
                label={t('catalog.field.name')}
                value={name}
                autoComplete="off"
                disabled={pending}
                onChange={setName}
                helpText={t('catalog.field.name.help')}
              />
              <TextField
                label={t('catalog.field.description')}
                value={description}
                multiline={4}
                autoComplete="off"
                disabled={pending}
                onChange={setDescription}
                helpText={t('catalog.field.description.help')}
              />

              <InlineStack gap="200">
                <Button variant="primary" loading={pending} disabled={name.trim() === ''} onClick={submit}>
                  Create catalog
                </Button>
                <Button url={developerPaths.catalogs(orgId)} disabled={pending}>
                  Cancel
                </Button>
              </InlineStack>

              <Text as="p" tone="subdued" variant="bodySm">
                A new catalog starts as a draft. Nothing is offered to anybody until you
                publish it.
              </Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
