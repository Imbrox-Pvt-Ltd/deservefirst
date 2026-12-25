'use client';

/**
 * Web · components/PartnerAccessSettings.tsx
 * Who else has keys to this store, and what they can reach.
 *
 * A partner asks; somebody here answers, with a list they read and change, and
 * never with "everything". An approval from before there was a list opens
 * nothing, and is shown as something to answer again.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  ButtonGroup,
  InlineStack,
  SettingsCard,
  Text,
  TextField,
  enumLabel,
  useTranslate,
} from '@deservefirst/ui';

import { decidePartnerAccess, letPartnerAskAgain } from '../app/actions/partners';
import type { ContentResult } from '../lib/content-admin';
import { attempt } from '../lib/content-attempt';
import type { PartnerAccessDto, PermissionDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { PermissionTree } from './staff/PermissionTree';

export interface PartnerAccessSettingsProps {
  readonly handle: string;
  readonly access: readonly PartnerAccessDto[];
  readonly canManage: boolean;
  /** What a store may give a partner at all. */
  readonly grantable: readonly PermissionDto[];
  /** What the reader holds here: nobody gives more than that. */
  readonly holding: readonly string[];
}

const STATUS_TONE = {
  active: 'success',
  pending: 'attention',
  paused: 'attention',
  revoked: 'critical',
} as const;

/** Approved without a list, or paused since: it has to be answered again. */
const opensNothing = (entry: PartnerAccessDto) =>
  entry.status === 'active' && !entry.createdByPartner && !entry.confirmed;

export function PartnerAccessSettings({ handle, access, canManage, grantable, holding }: PartnerAccessSettingsProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const [review, setReview] = useState<{ readonly id: string; readonly permissions: readonly string[] } | null>(null);
  const t = useTranslate();

  const removable = access.filter((entry) => entry.status !== 'revoked' && !entry.partnerOwnsStore);
  const [reason, setReason] = useState('');
  useUnsavedChanges(reason.trim() !== '' || review !== null);

  const run = (action: () => Promise<ContentResult<unknown>>) =>
    startTransition(async () => {
      setError(null);
      const result = await attempt(action);
      if (!result.ok) {
        setError(result.reason ? t(result.reason, result.params) : (result.error ?? t('state.actionFailed')));
        return;
      }
      setReason('');
      setReview(null);
      router.refresh();
    });

  const offered = grantable.map(({ key }) => key);
  const mayGive = (key: string) => offered.includes(key) && holding.includes(key);
  /** What they asked for or have, less what this reader cannot give. */
  const open = (entry: PartnerAccessDto) => setReview({ id: entry.id, permissions: entry.permissions.filter(mayGive) });

  const said = (entry: PartnerAccessDto) => {
    if (entry.status === 'pending') return t('partnerAccess.asked');
    if (entry.status === 'revoked') return entry.revokedReason ?? t('partnerAccess.removed');
    if (opensNothing(entry)) return t('partnerAccess.opensNothing');
    if (entry.accessLevel === 'full') return t('partnerAccess.hasFull');
    return entry.permissions.length === 1
      ? t('partnerAccess.permissions.one')
      : t('partnerAccess.permissions.many', { count: entry.permissions.length });
  };

  return (
    <BlockStack gap="400">
      {error ? (
        <Banner tone="critical" title={t('partnerAccess.failed.title')}>
          <Text as="p">{error}</Text>
        </Banner>
      ) : null}

      <SettingsCard title={t('partnerAccess.title')}>
        <BlockStack gap="400">
          <Text as="p" tone="subdued">
            {t('partnerAccess.body')}
          </Text>

          {access.length === 0 ? (
            <Text as="p" tone="subdued">
              {t('partnerAccess.empty')}
            </Text>
          ) : (
            access.map((entry) => (
              <BlockStack key={entry.id} gap="300">
                <InlineStack align="space-between" blockAlign="center" gap="200">
                  <BlockStack gap="100">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span" fontWeight="medium">
                        {entry.partnerName}
                      </Text>
                      <Badge tone={opensNothing(entry) ? 'attention' : STATUS_TONE[entry.status]}>
                        {entry.status === 'pending'
                          ? t('partnerAccess.status.requested')
                          : opensNothing(entry)
                            ? t('partnerAccess.status.notUsable')
                            : enumLabel(t, 'partnerAccess.status', entry.status)}
                      </Badge>
                      {entry.createdByPartner ? (
                        <Badge>{t('partnerAccess.builtThisStore')}</Badge>
                      ) : null}
                    </InlineStack>

                    <Text as="span" tone="subdued" variant="bodySm">{said(entry)}</Text>
                  </BlockStack>

                  {canManage ? (
                    <ButtonGroup>
                      {entry.createdByPartner ? null : entry.status === 'revoked' ? (
                        <Button
                          disabled={pending}
                          accessibilityLabel={t('partnerAccess.askAgain.named', { name: entry.partnerName })}
                          onClick={() => run(() => letPartnerAskAgain(handle, entry.id))}
                        >
                          {t('partnerAccess.askAgain')}
                        </Button>
                      ) : review?.id === entry.id ? null : (
                        <Button
                          disabled={pending}
                          accessibilityLabel={t('partnerAccess.review.named', { name: entry.partnerName })}
                          onClick={() => open(entry)}
                        >
                          {t(entry.status === 'active' && entry.confirmed ? 'partnerAccess.change' : 'partnerAccess.review')}
                        </Button>
                      )}
                      {removable.includes(entry) ? (
                        <Button
                          tone="critical"
                          variant="tertiary"
                          disabled={pending}
                          accessibilityLabel={t(entry.status === 'pending' ? 'partnerAccess.decline.named' : 'partnerAccess.remove.named', { name: entry.partnerName })}
                          onClick={() =>
                            run(() =>
                              decidePartnerAccess(handle, entry.id, {
                                grant: false,
                                reason: reason.trim() || t('partnerAccess.removedByStore'),
                              }),
                            )
                          }
                        >
                          {t(entry.status === 'pending' ? 'partnerAccess.decline' : 'partnerAccess.remove')}
                        </Button>
                      ) : null}
                    </ButtonGroup>
                  ) : null}
                </InlineStack>

                {review?.id === entry.id ? (
                  <BlockStack gap="300">
                    <Text as="p">{t('partnerAccess.review.body', { name: entry.partnerName })}</Text>
                    {entry.permissions.every(mayGive) ? null : (
                      <Text as="p" tone="subdued">{t('partnerAccess.review.less')}</Text>
                    )}
                    <PermissionTree
                      overview={{ roles: [], grantable, holding }}
                      saved={[]}
                      value={review.permissions}
                      disabled={pending}
                      onChange={(permissions) => setReview({ ...review, permissions })}
                    />
                    <ButtonGroup>
                      <Button
                        variant="primary"
                        loading={pending}
                        disabled={review.permissions.length === 0}
                        onClick={() =>
                          run(() =>
                            decidePartnerAccess(handle, entry.id, {
                              grant: true, accessLevel: 'limited', permissions: review.permissions,
                            }),
                          )
                        }
                      >
                        {t(entry.status === 'active' && entry.confirmed ? 'partnerAccess.saveChange' : 'partnerAccess.approve')}
                      </Button>
                      <Button disabled={pending} onClick={() => setReview(null)}>{t('partnerStores.dev.cancel')}</Button>
                    </ButtonGroup>
                  </BlockStack>
                ) : null}
              </BlockStack>
            ))
          )}

          {canManage && removable.length > 0 ? (
            <TextField
              label={t('partnerAccess.reason')}
              value={reason}
              onChange={setReason}
              autoComplete="off"
              helpText={t('partnerAccess.reason.help')}
            />
          ) : null}
        </BlockStack>
      </SettingsCard>
    </BlockStack>
  );
}
