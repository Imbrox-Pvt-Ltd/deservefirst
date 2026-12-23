'use client';

/**
 * Web · components/content/PageHistory.tsx
 * A page's saved versions, and the record of what changed.
 *
 * Two cards because they are two things: a version holds the words as they
 * stood and can be put back; the history says that something changed and cannot.
 * Layer: web.
 */

import { useState } from 'react';

import { formatStoreTime } from '@deservefirst/contracts';
import { Badge, BlockStack, Box, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { StoreClock } from '../../lib/content-admin';
import type { PageDto } from '../../lib/types';

/** One saved version of the page's content. */
export interface PageRevisionEntry {
  readonly id: string;
  readonly pageVersion: number;
  readonly title: string;
  readonly body: string;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly createdAt: string;
}

export interface PageHistoryEntry {
  readonly id: string;
  readonly message: string;
  readonly at: string;
  readonly changes: readonly { field: string }[];
}

export function PageHistory({
  page,
  revisions,
  history,
  clock,
  pending,
  onRestore,
}: {
  page: PageDto;
  revisions: readonly PageRevisionEntry[];
  history: readonly PageHistoryEntry[];
  clock: StoreClock;
  pending: boolean;
  onRestore(revisionId: string): void;
}) {
  const t = useTranslate();
  /** Which version is expanded for a look before anybody restores it. */
  const [previewing, setPreviewing] = useState<string | null>(null);
  const when = (iso: string) => formatStoreTime(iso, { ...clock, withTime: true });

  return (
    <BlockStack gap="400">
      <Card>
        <Box padding="400">
          <BlockStack gap="300">
            <Text as="h2" variant="headingSm">{t('page.versions.title')}</Text>
            {revisions.length === 0 ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {t('page.versions.empty')}
              </Text>
            ) : (
              <BlockStack gap="300">
                {revisions.map((revision) => (
                  <BlockStack gap="100" key={revision.id}>
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span" variant="bodySm">
                        {t('page.versions.version', { number: revision.pageVersion })}
                      </Text>
                      {revision.pageVersion === page.version ? (
                        <Badge tone="success">{t('page.versions.current')}</Badge>
                      ) : null}
                      {revision.reason === 'restored' ? (
                        <Badge tone="info">{t('page.versions.restoredFrom', { version: revision.restoredFromVersion ?? '?' })}</Badge>
                      ) : null}
                    </InlineStack>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {when(revision.createdAt)}
                      {revision.authorName ? ` · ${revision.authorName}` : ''}
                    </Text>
                    <InlineStack gap="200">
                      <Button
                        size="slim"
                        onClick={() =>
                          setPreviewing(previewing === revision.id ? null : revision.id)
                        }
                      >
                        {previewing === revision.id ? t('page.versions.hide') : t('page.versions.preview')}
                      </Button>
                      {revision.pageVersion === page.version ? null : (
                        <Button size="slim" loading={pending} onClick={() => onRestore(revision.id)}>
                          {t('page.versions.restore')}
                          </Button>
                      )}
                    </InlineStack>
                    {previewing === revision.id ? (
                      <Box padding="200">
                        {/*
                          * The stored markup, shown as markup.
                          *
                          * Deliberately not rendered as HTML here. This is
                          * the text being restored, and a merchant deciding
                          * between two versions needs to see the difference
                          * — rendering it would hide exactly the markup
                          * changes they are choosing between.
                          */}
                        <Text as="p" variant="bodySm">{revision.title}</Text>
                        <pre
                          style={{
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            fontSize: 12,
                            margin: 0,
                          }}
                        >
                          {revision.body === '' ? t('page.versions.empty.body') : revision.body}
                        </pre>
                      </Box>
                    ) : null}
                  </BlockStack>
                ))}
              </BlockStack>
            )}
            <Text as="p" tone="subdued" variant="bodySm">
              {/*
                * What a restore does NOT touch, said before it is pressed.
                * A merchant restoring last week's wording must not discover
                * afterwards that the page's address moved with it.
                */}
              {t('page.versions.note', { visibility: t(`page.visibility.${page.status === 'published' ? 'visible' : 'hidden'}`).toLowerCase() })}
            </Text>
          </BlockStack>
        </Box>
      </Card>

      <Card>
        <Box padding="400">
          <BlockStack gap="300">
            <Text as="h2" variant="headingSm">{t('page.history.title')}</Text>
            {history.length === 0 ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {t('page.history.empty')}
              </Text>
            ) : (
              <BlockStack gap="200">
                {history.map((entry) => (
                  <BlockStack gap="50" key={entry.id}>
                    <Text as="p" variant="bodySm">{entry.message}</Text>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {when(entry.at)}
                      {entry.changes.length > 0
                        ? ` · ${entry.changes.map((change) => change.field).join(', ')}`
                        : ''}
                    </Text>
                  </BlockStack>
                ))}
              </BlockStack>
            )}
            <Text as="p" tone="subdued" variant="bodySm">
              {/*
                * The distinction this whole panel turns on. The timeline
                * records THAT a page changed and which fields moved; it
                * does not keep the body as it was. So there is nothing to
                * restore to, and a "Restore" button beside these rows
                * would be the dead control R5 exists to catch.
                */}
              {t('page.history.note')}
            </Text>
          </BlockStack>
        </Box>
      </Card>
    </BlockStack>
  );
}
