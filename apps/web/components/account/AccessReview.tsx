'use client';

/**
 * Web · components/account/AccessReview.tsx
 * Everybody and everything that is paused until the owner has looked at them.
 *
 * Reached right after somebody kept an account whose address they had never
 * confirmed. Most of them know every name here and let all back in at once; the
 * one who finds a name they do not know ends that access for good.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Banner, BlockStack, Button, Card, InlineStack, Modal, Page, Text, useTranslate } from '@deservefirst/ui';

import { decideAccess, type ReviewResult } from '../../app/actions/access-review';
import { roleLabels } from '../../lib/staff-access';

export interface WaitingAccessDto {
  readonly kind: 'person' | 'partner' | 'app' | 'address';
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly roles: readonly { readonly name: string; readonly preset: string | null; readonly system: boolean }[];
  readonly storeNames: readonly string[];
  /** A partner the reader works for. Somebody else lets it back in. */
  readonly readerWorksThere?: boolean;
}

const KINDS = ['person', 'partner', 'app', 'address'] as const;

export function AccessReview({ waiting }: { readonly waiting: readonly WaitingAccessDto[] }) {
  const t = useTranslate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refused, setRefused] = useState<ReviewResult | null>(null);
  const [removing, setRemoving] = useState<WaitingAccessDto | null>(null);

  const decide = (entries: readonly WaitingAccessDto[], allow: boolean) =>
    startTransition(async () => {
      const result = await decideAccess(entries.map((entry) => entry.id), allow).catch(() => ({
        ok: false,
        error: 'error.unreachable',
      }));
      setRefused(result.ok ? null : result);
      setRemoving(null);
      router.refresh();
    });

  const offered = waiting.filter((entry) => !entry.readerWorksThere);
  const problem = refused?.error ? (
    <Banner tone="critical">{t(refused.error, refused.params)}</Banner>
  ) : null;

  return (
    <Page
      title={t('access.review.title')}
      narrowWidth
      backAction={{ content: t('chrome.allStores'), url: '/' }}
    >
      <BlockStack gap="400">
        {problem}
        {waiting.length === 0 ? (
          <Banner tone="success">{t('access.review.done')}</Banner>
        ) : (
          <>
            <Text as="p">{t('access.review.intro')}</Text>
            {offered.length > 0 ? (
              <div>
                <Button variant="primary" loading={pending} onClick={() => decide(offered, true)}>
                  {t('access.review.allowAll')}
                </Button>
              </div>
            ) : null}
          </>
        )}
        {KINDS.map((kind) => {
          const entries = waiting.filter((entry) => entry.kind === kind);
          if (entries.length === 0) return null;
          return (
            <Card key={kind}>
              <BlockStack gap="400">
                <Text as="h2" variant="headingSm">
                  {t(`access.review.kind.${kind}`)}
                </Text>
                {kind === 'partner' ? <Text as="p">{t('access.review.partnerNotOffered')}</Text> : null}
                {entries.map((entry) => (
                  <BlockStack key={entry.id} gap="200">
                    <BlockStack gap="50">
                      <Text as="h3" fontWeight="medium">
                        {entry.name}
                      </Text>
                      {entry.email && entry.email !== entry.name ? (
                        <Text as="p" tone="subdued" variant="bodySm">{entry.email}</Text>
                      ) : null}
                      <Text as="p" tone="subdued" variant="bodySm">
                        {[...(entry.kind === 'person' ? [roleLabels(t, entry.roles)] : []), ...entry.storeNames].join(' · ')}
                      </Text>
                      {entry.readerWorksThere ? (
                        <Text as="p" tone="subdued" variant="bodySm">{t('partnerAccess.yourOwn')}</Text>
                      ) : null}
                    </BlockStack>
                    <InlineStack gap="200">
                      {entry.readerWorksThere ? null : (
                        <Button
                          disabled={pending}
                          accessibilityLabel={t('staff.actionFor', { action: t('access.review.allow'), name: entry.name })}
                          onClick={() => decide([entry], true)}
                        >
                          {t('access.review.allow')}
                        </Button>
                      )}
                      <Button
                        tone="critical"
                        disabled={pending}
                        accessibilityLabel={t('staff.actionFor', { action: t('access.review.remove'), name: entry.name })}
                        onClick={() => setRemoving(entry)}
                      >
                        {t('access.review.remove')}
                      </Button>
                    </InlineStack>
                  </BlockStack>
                ))}
              </BlockStack>
            </Card>
          );
        })}
        <Text as="p" tone="subdued" variant="bodySm">
          {t('access.review.also')}
        </Text>
      </BlockStack>
      {removing ? (
        <Modal
          open
          title={t('access.review.remove.title', { name: removing.name })}
          onClose={() => setRemoving(null)}
          destructive
          primaryAction={{
            content: t('access.review.remove'),
            loading: pending,
            onAction: () => decide([removing], false),
          }}
          secondaryAction={{ content: t('platform.cancel'), onAction: () => setRemoving(null) }}
        >
          <Text as="p">{t(`access.review.remove.${removing.kind}`)}</Text>
        </Modal>
      ) : null}
    </Page>
  );
}
