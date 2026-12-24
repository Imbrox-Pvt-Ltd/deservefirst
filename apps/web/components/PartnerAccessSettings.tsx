'use client';

/**
 * Web · components/PartnerAccessSettings.tsx
 * Who else has keys to this store, and what they can reach.
 *
 * This is the merchant's half of the partner gate and the only screen that can
 * open it. The design point it has to carry is that a request is not a grant:
 * a partner asking for full access is shown as an ASK, with the narrower answer
 * one click away, so the easy path is the considered one rather than the
 * permissive one.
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
  Checkbox,
  InlineStack,
  SettingsCard,
  Text,
  TextField,
  enumLabel,
  useTranslate,
} from '@deservefirst/ui';

import { decidePartnerAccess } from '../app/actions/partners';
import { permissionLabel } from '../lib/declared-words';
import type { PartnerAccessDto } from '../lib/types';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';

export interface PartnerAccessSettingsProps {
  readonly handle: string;
  readonly access: readonly PartnerAccessDto[];
  /** Store permissions the merchant can hand out, from the manifests. */
  readonly grantable: readonly { key: string; label: string }[];
  readonly canManage: boolean;
}

const STATUS_TONE = {
  active: 'success',
  pending: 'attention',
  paused: 'attention',
  revoked: 'critical',
} as const;

export function PartnerAccessSettings({
  handle,
  access,
  grantable,
  canManage,
}: PartnerAccessSettingsProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const t = useTranslate();

  /**
   * The access level as a phrase, not a word.
   *
   * It is interpolated into two different sentences ("Asking for …", "They
   * asked for …"), so it has to be a translatable unit rather than a switch in
   * the JSX — French wants "un accès complet" with its article, and a bare
   * adjective glued into a sentence cannot carry one.
   */
  const levelLabel = (level: string) =>
    level === 'full' ? t('partnerAccess.level.full') : t('partnerAccess.level.limited');
  /** Which request is being answered, and with what. Null means none is open. */
  const [answering, setAnswering] = useState<string | null>(null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [reason, setReason] = useState('');
  useUnsavedChanges(answering !== null && (chosen.length > 0 || reason.trim() !== ''));

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      setAnswering(null);
      setChosen([]);
      setReason('');
      router.refresh();
    });

  const toggle = (key: string) =>
    setChosen((current) =>
      current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key],
    );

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
            {t('partnerAccess.subtitle')}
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
                      <Badge tone={STATUS_TONE[entry.status]}>
                        {entry.status === 'pending'
                          ? t('partnerAccess.status.requested')
                          : enumLabel(t, 'partnerAccess.status', entry.status)}
                      </Badge>
                      {entry.createdByPartner ? (
                        <Badge>{t('partnerAccess.builtThisStore')}</Badge>
                      ) : null}
                    </InlineStack>

                    <Text as="span" tone="subdued" variant="bodySm">
                      {entry.status === 'pending'
                        ? t('partnerAccess.asking', { level: levelLabel(entry.accessLevel) })
                        : entry.status === 'revoked'
                          ? (entry.revokedReason ?? t('partnerAccess.removed'))
                          : entry.accessLevel === 'full'
                            ? t('partnerAccess.hasFull')
                            : entry.permissions.length === 1
                              ? t('partnerAccess.permissions.one')
                              : t('partnerAccess.permissions.many', {
                                  count: entry.permissions.length,
                                })}
                    </Text>
                  </BlockStack>

                  {canManage && entry.status !== 'revoked' ? (
                    <ButtonGroup>
                      {entry.status === 'pending' ? (
                        <Button
                          disabled={pending}
                          onClick={() => {
                            setAnswering(entry.id);
                            setChosen([]);
                          }}
                        >
                          {t('partnerAccess.choose')}
                        </Button>
                      ) : null}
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

                {answering === entry.id ? (
                  <BlockStack gap="300">
                    <Text as="p" tone="subdued" variant="bodySm">
                      {t('partnerAccess.theyAsked', { level: levelLabel(entry.accessLevel) })}
                    </Text>

                    {grantable.map((permission) => (
                      <Checkbox
                        key={permission.key}
                        label={permissionLabel(t, permission)}
                        checked={chosen.includes(permission.key)}
                        onChange={() => toggle(permission.key)}
                      />
                    ))}

                    <InlineStack gap="200">
                      <Button
                        variant="primary"
                        disabled={pending || chosen.length === 0}
                        onClick={() =>
                          run(() =>
                            decidePartnerAccess(handle, entry.id, {
                              grant: true,
                              accessLevel: 'limited',
                              permissions: chosen,
                            }),
                          )
                        }
                      >
                        {chosen.length
                          ? t('partnerAccess.grantThese.counted', { count: chosen.length })
                          : t('partnerAccess.grantThese')}
                      </Button>
                      <Button
                        disabled={pending}
                        onClick={() =>
                          run(() =>
                            decidePartnerAccess(handle, entry.id, {
                              grant: true,
                              accessLevel: 'full',
                            }),
                          )
                        }
                      >
                        {t('partnerAccess.grantFull')}
                      </Button>
                      <Button variant="tertiary" disabled={pending} onClick={() => setAnswering(null)}>
                        {t('partnerAccess.cancel')}
                      </Button>
                    </InlineStack>
                  </BlockStack>
                ) : null}
              </BlockStack>
            ))
          )}

          {canManage && access.some((entry) => entry.status !== 'revoked') ? (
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
