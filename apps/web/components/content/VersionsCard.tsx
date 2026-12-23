'use client';

/**
 * Web · components/content/VersionsCard.tsx
 * The saved versions of a page or a post: look at one, put it back.
 *
 * One card for both, so a restore looks and promises the same everywhere: the
 * words come back, and the address, the visibility and the date stay.
 * Layer: web.
 */

import { useState } from 'react';

import { formatStoreTime } from '@deservefirst/contracts';
import { Badge, BlockStack, Box, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { StoreClock } from '../../lib/content-admin';

/** One saved version of the content, whichever kind of record it belongs to. */
export interface SavedVersion {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly excerpt?: string | null;
  readonly authorName: string | null;
  readonly reason: 'saved' | 'restored';
  readonly restoredFromVersion: number | null;
  readonly createdAt: string;
}

export function VersionsCard({
  current,
  versions,
  note,
  clock,
  pending,
  onRestore,
}: {
  /**
   * The words the record holds now. Compared, rather than its version number:
   * hiding or scheduling moves that number and leaves no version behind.
   */
  current: { readonly title: string; readonly body: string; readonly excerpt?: string | null };
  versions: readonly SavedVersion[];
  /** What a restore does not touch, said before it is pressed. */
  note: string;
  clock: StoreClock;
  pending: boolean;
  /** Absent for somebody who may read versions and not restore them. */
  onRestore?(versionId: string): void;
}) {
  const t = useTranslate();
  /** Which version is expanded for a look before anybody restores it. */
  const [open, setOpen] = useState<string | null>(null);
  const held = versions.find(
    (version) =>
      version.title === current.title &&
      version.body === current.body &&
      (version.excerpt ?? '') === (current.excerpt ?? ''),
  );

  return (
    <Card>
      <BlockStack gap="300">
        <Text as="h2" variant="headingSm">{t('page.versions.title')}</Text>
        {versions.length === 0 ? (
          <Text as="p" tone="subdued" variant="bodySm">{t('page.versions.empty')}</Text>
        ) : null}
        {versions.map((version) => (
          <div key={version.id} data-version={version.number}>
            <BlockStack gap="100">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" variant="bodySm">
                  {t('page.versions.version', { number: version.number })}
                </Text>
                {version === held ? (
                  <Badge tone="success">{t('page.versions.current')}</Badge>
                ) : null}
                {version.reason === 'restored' ? (
                  <Badge tone="info">
                    {t('page.versions.restoredFrom', { version: version.restoredFromVersion ?? '?' })}
                  </Badge>
                ) : null}
              </InlineStack>
              <Text as="p" tone="subdued" variant="bodySm">
                {formatStoreTime(version.createdAt, { ...clock, withTime: true })}
                {version.authorName ? ` · ${version.authorName}` : ''}
              </Text>
              <InlineStack gap="200">
                <Button size="slim" onClick={() => setOpen(open === version.id ? null : version.id)}>
                  {t(open === version.id ? 'page.versions.hide' : 'page.versions.preview')}
                </Button>
                {onRestore && version !== held ? (
                  <Button size="slim" loading={pending} onClick={() => onRestore(version.id)}>
                    {t('page.versions.restore')}
                  </Button>
                ) : null}
              </InlineStack>
              {open === version.id ? (
                <Box padding="200">
                  {/* The stored markup, shown as markup: rendering it would
                      hide the very changes somebody is choosing between. */}
                  <Text as="p" variant="bodySm">{version.title}</Text>
                  {[version.excerpt ?? '', version.body || t('page.versions.empty.body')]
                    .filter((text) => text !== '')
                    .map((text, index) => (
                      <pre
                        key={index}
                        style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12, margin: 0 }}
                      >
                        {text}
                      </pre>
                    ))}
                </Box>
              ) : null}
            </BlockStack>
          </div>
        ))}
        <Text as="p" tone="subdued" variant="bodySm">{note}</Text>
      </BlockStack>
    </Card>
  );
}
