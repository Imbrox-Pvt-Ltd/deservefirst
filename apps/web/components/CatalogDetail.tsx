'use client';

/**
 * Web · components/CatalogDetail.tsx
 * One catalog: its name, its state, and the moves it can actually make.
 *
 * Only the ALLOWED transitions are offered. The domain declares a state machine
 * — draft ⇄ published, either to archived, archived back to draft — and this
 * screen reads it rather than drawing three buttons and letting the server
 * refuse two of them. A control that exists and then says no is the fake
 * affordance R5 is about.
 *
 * What is deliberately absent: anything about products, buyers or prices. The
 * catalog ITEMS model is not built, and a panel collecting them into a void
 * would be worse than saying so.
 * Layer: web.
 */

import { Badge, Banner, BlockStack, Box, Button, Card, InlineStack, Page, Text, TextField, useTranslate } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  addCatalogItem,
  deleteCatalog,
  removeCatalogItem,
  renameCatalog,
  setCatalogStatus,
} from '../app/actions/catalogs';
import type { CatalogDto } from '../lib/types';
import { useStoreTime } from './StoreTime';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

/**
 * The same table the domain declares, mirrored for the buttons.
 *
 * Two copies of one rule is a real cost; it is paid here because the server is
 * the authority and the client still has to know what to draw. The API refuses
 * anything this gets wrong, so the failure mode is a missing button rather than
 * a broken write — and `catalogs-transitions.test.mjs` fails if they drift.
 */
const NEXT: Record<CatalogDto['status'], readonly CatalogDto['status'][]> = {
  draft: ['published', 'archived'],
  published: ['draft', 'archived'],
  archived: ['draft'],
};

const LABEL: Record<CatalogDto['status'], string> = {
  draft: 'Move back to draft',
  published: 'Publish',
  archived: 'Archive',
};

const TONE: Record<CatalogDto['status'], 'success' | 'info' | undefined> = {
  published: 'success',
  draft: 'info',
  archived: undefined,
};

export interface CatalogItemDto {
  readonly id: string;
  readonly catalogId: string;
  readonly title: string;
  readonly sku: string | null;
  readonly priceAmount: string | null;
  readonly priceCurrency: string | null;
  readonly note: string | null;
}

/** One buyer's acceptance of this catalog, as the partner sees it. */
export interface CatalogAdoptionDto {
  readonly storeId: string;
  readonly storeName: string | null;
  readonly createdCount: number;
  readonly skippedCount: number;
  readonly repricedCount: number;
  readonly adoptedAt: string;
}

export interface CatalogDetailProps {
  readonly orgId: string;
  readonly catalog: CatalogDto;
  readonly items: readonly CatalogItemDto[];
  readonly adoptions: readonly CatalogAdoptionDto[];
  readonly canManage: boolean;
}

export function CatalogDetail({
  orgId,
  catalog,
  items,
  adoptions,
  canManage,
}: CatalogDetailProps) {
  const router = useRouter();
  const t = useTranslate();
  const when = useStoreTime();
  const [itemTitle, setItemTitle] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [itemAmount, setItemAmount] = useState('');
  const [itemCurrency, setItemCurrency] = useState('');
  const [name, setName] = useState(catalog.name);
  const [description, setDescription] = useState(catalog.description);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);

  const dirty = name !== catalog.name || description !== catalog.description;
  useUnsavedChanges(dirty || itemTitle !== '' || itemSku !== '' || itemAmount !== '');

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      if (after) after();
      else router.refresh();
    });
  };

  return (
    <Page
      title={catalog.name}
      titleMetadata={
        <Badge tone={TONE[catalog.status]}>{t(`catalogs.status.${catalog.status}`)}</Badge>
      }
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
                disabled={pending || !canManage}
                onChange={setName}
              />
              <TextField
                label={t('catalog.field.description')}
                value={description}
                multiline={4}
                autoComplete="off"
                disabled={pending || !canManage}
                onChange={setDescription}
              />
              {canManage ? (
                <InlineStack gap="200">
                  <Button
                    variant="primary"
                    loading={pending}
                    disabled={!dirty}
                    onClick={() => run(() => renameCatalog(orgId, catalog.id, { name, description }))}
                  >
                    Save
                  </Button>
                </InlineStack>
              ) : null}
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="200">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">
                Address
              </Text>
              <Text as="p" breakWord>
                {catalog.handle}
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Fixed when the catalog was created. Renaming it above does not change this,
                so anything already pointing at this catalog keeps working.
              </Text>
            </BlockStack>
          </Box>
        </Card>

        {canManage ? (
          <Card>
            <Box padding="200">
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">
                  State
                </Text>
                <InlineStack gap="200">
                  {NEXT[catalog.status].map((next) => (
                    <Button
                      key={next}
                      loading={pending}
                      tone={next === 'archived' ? 'critical' : undefined}
                      onClick={() => run(() => setCatalogStatus(orgId, catalog.id, next))}
                    >
                      {LABEL[next]}
                    </Button>
                  ))}
                </InlineStack>
                <Text as="p" tone="subdued" variant="bodySm">
                  Publishing offers this catalog to the merchants it was built for.
                  Archiving takes it out of use and keeps it; an archived catalog comes
                  back as a draft so it is looked at before it is offered again.
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}

        <Card>
          <Box padding="200">
            <BlockStack gap="200">
              <Text as="h2" variant="headingSm">
                What is in it
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                {/**
                  * Why these are the partner's OWN lines rather than a product
                  * picker. Products belong to a store; a catalog belongs to the
                  * organisation, and a picker reaching into a client's
                  * catalogue would cross a tenant boundary the platform refuses.
                  */}
                Your own description of what you offer. These are not a merchant’s products —
                a catalog belongs to your organisation, and a merchant adopting it turns these
                lines into products in their own store.
              </Text>

              {items.length === 0 ? (
                <Text as="p" tone="subdued">
                  No lines yet.
                </Text>
              ) : (
                <BlockStack gap="200">
                  {items.map((item) => (
                    <InlineStack key={item.id} gap="200" blockAlign="center" align="space-between">
                      <BlockStack gap="50">
                        <InlineStack gap="200" blockAlign="center">
                          <Text as="span" fontWeight="medium">
                            {item.title}
                          </Text>
                          {item.sku ? (
                            <Text as="span" tone="subdued" variant="bodySm">
                              {item.sku}
                            </Text>
                          ) : null}
                        </InlineStack>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {item.priceAmount && item.priceCurrency
                            ? `${item.priceAmount} ${item.priceCurrency}`
                            : 'Price on request'}
                        </Text>
                      </BlockStack>
                      {canManage ? (
                        <Button
                          size="slim"
                          disabled={pending}
                          onClick={() => run(() => removeCatalogItem(orgId, catalog.id, item.id))}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </InlineStack>
                  ))}
                </BlockStack>
              )}

              {canManage ? (
                <BlockStack gap="200">
                  <InlineStack gap="200" blockAlign="end">
                    <Box width="100%">
                      <TextField
                        label={t('catalog.field.line')}
                        placeholder="Linen apron"
                        autoComplete="off"
                        value={itemTitle}
                        disabled={pending}
                        onChange={setItemTitle}
                      />
                    </Box>
                    <Box width="140px">
                      <TextField
                        label={t('catalog.field.code')}
                        placeholder="AP-01"
                        autoComplete="off"
                        value={itemSku}
                        disabled={pending}
                        onChange={setItemSku}
                      />
                    </Box>
                    <Box width="120px">
                      <TextField
                        label={t('products.column.price')}
                        placeholder="24.50"
                        autoComplete="off"
                        value={itemAmount}
                        disabled={pending}
                        onChange={setItemAmount}
                      />
                    </Box>
                    <Box width="110px">
                      <TextField
                        label={t('catalog.field.currency')}
                        placeholder="GBP"
                        autoComplete="off"
                        value={itemCurrency}
                        disabled={pending}
                        onChange={setItemCurrency}
                      />
                    </Box>
                    <Button
                      variant="primary"
                      loading={pending}
                      disabled={itemTitle.trim() === ''}
                      onClick={() =>
                        run(
                          () =>
                            addCatalogItem(orgId, catalog.id, {
                              title: itemTitle,
                              sku: itemSku || undefined,
                              priceAmount: itemAmount || undefined,
                              priceCurrency: itemCurrency || undefined,
                            }),
                          () => {
                            setItemTitle('');
                            setItemSku('');
                            setItemAmount('');
                            setItemCurrency('');
                          },
                        )
                      }
                    >
                      Add line
                    </Button>
                  </InlineStack>
                  <Text as="p" tone="subdued" variant="bodySm">
                    A price needs both an amount and a currency, or neither — an amount on its
                    own is 40 of what?
                  </Text>
                </BlockStack>
              ) : null}
              {canManage ? (
                <Box>
                  <Button
                    tone="critical"
                    loading={pending}
                    onClick={() =>
                      run(
                        () => deleteCatalog(orgId, catalog.id),
                        () => router.push(developerPaths.catalogs(orgId)),
                      )
                    }
                  >
                    Delete catalog
                  </Button>
                </Box>
              ) : null}
            </BlockStack>
          </Box>
        </Card>

        {/**
          * Who has taken this catalog.
          *
          * The question the whole feature is for, and it had no answer: a
          * partner could publish to a dozen stockists and the only trace of an
          * acceptance was a sentence in each imported product's description,
          * inside a store the partner cannot read.
          *
          * Counts and dates, nothing else. A "conversion rate" or a chart drawn
          * from three rows would be a number a partner makes decisions on and
          * that means nothing (R5).
          */}
        <Card>
          <Box padding="400">
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">Who has taken this</Text>

              {adoptions.length === 0 ? (
                <Text as="p" tone="subdued">
                  {catalog.status === 'published'
                    ? 'No stockist has taken this catalog yet. It is published, so any store you are linked to can.'
                    : 'Nobody can take this until it is published.'}
                </Text>
              ) : (
                <BlockStack gap="200">
                  {adoptions.map((adoption) => (
                    <BlockStack gap="50" key={`${adoption.storeId}-${adoption.adoptedAt}`}>
                      <Text as="span" fontWeight="medium">
                        {adoption.storeName ?? adoption.storeId}
                      </Text>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {`${adoption.createdCount} product${
                          adoption.createdCount === 1 ? '' : 's'
                        } on ${when(adoption.adoptedAt)}`}
                        {adoption.repricedCount > 0
                          ? ` · ${adoption.repricedCount} arrived without a price, quoted in another currency`
                          : ''}
                        {adoption.skippedCount > 0 ? ` · ${adoption.skippedCount} skipped` : ''}
                      </Text>
                    </BlockStack>
                  ))}
                </BlockStack>
              )}
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
