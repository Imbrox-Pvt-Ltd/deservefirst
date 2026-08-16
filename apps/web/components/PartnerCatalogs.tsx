'use client';

/**
 * Web · components/PartnerCatalogs.tsx
 * Catalogs an agency has published to this store, and taking one.
 *
 * A copy, not a subscription. What lands belongs to the merchant — they can
 * price it, rename it and delete it — and the agency changing their catalog
 * later does not silently change this shop's products. Anything else would let
 * an agency reprice somebody's storefront without them knowing, which is a
 * different product and a much larger promise.
 *
 * Everything arrives as a draft, and the screen says so before the button is
 * pressed rather than after: an import that put twenty unseen items on a live
 * storefront would be the merchant's problem to undo in public.
 * Layer: web.
 */

import { Badge, Banner, BlockStack, Button, Card, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { adoptPartnerCatalog } from '../app/actions/partner-catalogs';

export interface AvailableCatalogDto {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly catalogId: string;
  readonly name: string;
  readonly description: string;
  readonly lineCount: number;
}

export function PartnerCatalogs({
  handle,
  catalogs,
  canImport,
}: {
  readonly handle: string;
  readonly catalogs: readonly AvailableCatalogDto[];
  readonly canImport: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const t = useTranslate();
  const [pending, startTransition] = useTransition();

  const adopt = (entry: AvailableCatalogDto) =>
    startTransition(async () => {
      setError(null);
      setNote(null);
      const result = await adoptPartnerCatalog(handle, entry.partnerId, entry.catalogId);
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      setNote(
        t(result.created === 1 ? 'state.import.drafts.one' : 'state.import.drafts.many', { count: result.created ?? 0 }),
      );
      router.refresh();
    });

  return (
    <Page
      title="Partner catalogs"
      subtitle="Sets of products the agencies you work with have published to this store"
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title="That did not work" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}
        {note ? (
          <Banner tone="success" onDismiss={() => setNote(null)}>
            <Text as="p">{note} Find them in Products, filtered to drafts.</Text>
          </Banner>
        ) : null}

        {catalogs.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                No catalogs available
              </Text>
              <Text as="p" tone="subdued">
                {/**
                  * The two conditions, named. "Nothing here" without them reads
                  * as a broken feature rather than as a state the merchant can
                  * do something about.
                  */}
                A catalog shows up here once an agency you have given access to this store
                publishes one. You approve agencies in Settings, under Users.
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <BlockStack gap="300">
            {catalogs.map((entry) => (
              <Card key={`${entry.partnerId}:${entry.catalogId}`}>
                <BlockStack gap="300">
                  <InlineStack gap="300" blockAlign="start" align="space-between">
                    <BlockStack gap="100">
                      <InlineStack gap="200" blockAlign="center">
                        <Text as="h2" variant="headingSm">
                          {entry.name}
                        </Text>
                        <Badge>{entry.partnerName}</Badge>
                      </InlineStack>
                      {entry.description ? (
                        <Text as="p" tone="subdued" variant="bodySm">
                          {entry.description}
                        </Text>
                      ) : null}
                      <Text as="p" tone="subdued" variant="bodySm">
                        {entry.lineCount === 1 ? '1 line' : `${entry.lineCount} lines`}
                      </Text>
                    </BlockStack>

                    {canImport ? (
                      <Button
                        variant="primary"
                        loading={pending}
                        disabled={entry.lineCount === 0}
                        onClick={() => adopt(entry)}
                      >
                        Import as drafts
                      </Button>
                    ) : null}
                  </InlineStack>

                  <Text as="p" tone="subdued" variant="bodySm">
                    Importing copies these lines into your products. They arrive as drafts, they
                    are yours to change, and later changes to {entry.partnerName}’s catalog will
                    not touch them.
                  </Text>
                </BlockStack>
              </Card>
            ))}
          </BlockStack>
        )}
      </BlockStack>
    </Page>
  );
}
