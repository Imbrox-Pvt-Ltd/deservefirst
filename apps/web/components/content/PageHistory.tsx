'use client';

/**
 * Web · components/content/PageHistory.tsx
 * A page's saved versions, and the record of what changed.
 *
 * Two cards because they are two things: a version holds the words as they
 * stood and can be put back; the history says that something changed and cannot.
 * Layer: web.
 */

import { formatStoreTime } from '@deservefirst/contracts';
import { BlockStack, Card, Text, useTranslate } from '@deservefirst/ui';

import type { StoreClock } from '../../lib/content-admin';
import type { PageDto } from '../../lib/types';
import { VersionsCard } from './VersionsCard';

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
  /** Absent for somebody who may not change the page. */
  onRestore?(revisionId: string): void;
}) {
  const t = useTranslate();
  const when = (iso: string) => formatStoreTime(iso, { ...clock, withTime: true });

  return (
    <BlockStack gap="400">
      <VersionsCard
        current={page}
        versions={revisions.map((revision) => ({ ...revision, number: revision.pageVersion }))}
        note={t('page.versions.note', {
          visibility: t(`page.visibility.${page.status === 'published' ? 'visible' : 'hidden'}`).toLowerCase(),
        })}
        clock={clock}
        pending={pending}
        onRestore={onRestore}
      />

      <Card>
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
      </Card>
    </BlockStack>
  );
}
