'use client';

/**
 * Web · components/PartnerAccessSettings.tsx
 * Who else has keys to this store, and what they can reach.
 *
 * Letting a partner in is not offered yet, and one sentence says so. What was
 * asked or approved before is still listed, as what it is: a store approved for
 * a partner who did not build it opens nothing, and can be taken back here.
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

import { decidePartnerAccess } from '../app/actions/partners';
import type { PartnerAccessDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface PartnerAccessSettingsProps {
  readonly handle: string;
  readonly access: readonly PartnerAccessDto[];
  readonly canManage: boolean;
}

const STATUS_TONE = {
  active: 'success',
  pending: 'attention',
  paused: 'attention',
  revoked: 'critical',
} as const;

/** Approved, and nothing reads the approval: only a store they built opens for them. */
const opensNothing = (entry: PartnerAccessDto) => entry.status === 'active' && !entry.createdByPartner;

export function PartnerAccessSettings({ handle, access, canManage }: PartnerAccessSettingsProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const t = useTranslate();

  const removable = access.filter((entry) => entry.status !== 'revoked' && !entry.partnerOwnsStore);
  const [reason, setReason] = useState('');
  useUnsavedChanges(reason.trim() !== '');

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      setReason('');
      router.refresh();
    });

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
            {t('partnerAccess.notOffered')}
          </Text>

          {access.length === 0 ? (
            <Text as="p" tone="subdued">
              {t('partnerAccess.empty')}
            </Text>
          ) : (
            access.map((entry) => (
              <BlockStack key={entry.id} gap="200">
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

                    <Text as="span" tone="subdued" variant="bodySm">
                      {entry.status === 'pending'
                        ? t('partnerAccess.asked')
                        : entry.status === 'revoked'
                          ? (entry.revokedReason ?? t('partnerAccess.removed'))
                          : opensNothing(entry)
                            ? t('partnerAccess.opensNothing')
                            : entry.accessLevel === 'full'
                              ? t('partnerAccess.hasFull')
                              : entry.permissions.length === 1
                                ? t('partnerAccess.permissions.one')
                                : t('partnerAccess.permissions.many', {
                                    count: entry.permissions.length,
                                  })}
                    </Text>
                  </BlockStack>

                  {canManage && removable.includes(entry) ? (
                    <ButtonGroup>
                      <Button
                        tone="critical"
                        variant="tertiary"
                        disabled={pending}
                        onClick={() =>
                          run(() =>
                            decidePartnerAccess(handle, entry.id, {
                              grant: false,
                              reason: reason.trim() || t('partnerAccess.removedByStore'),
                            }),
                          )
                        }
                      >
                        {t('partnerAccess.remove')}
                      </Button>
                    </ButtonGroup>
                  ) : null}
                </InlineStack>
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
