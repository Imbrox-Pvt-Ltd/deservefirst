'use client';

/**
 * Web · components/developer/DeveloperStore.tsx
 * One store of the organization's list.
 *
 * Of a client's store it says what the client allowed, and nothing of the
 * client that the store's own site does not show.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';
import { Badge, Banner, BlockStack, Card, Link, Modal, Page, Text, toast, useLocale, useTranslate } from '@deservefirst/ui';

import { mailto } from '../../lib/mailto';
import { leaveClientStore } from '../../app/actions/developer';
import { formatMerchantDate } from '../../app/format-merchant-date';
import { attempt } from '../../lib/content-attempt';
import { permissionLabel } from '../../lib/declared-words';
import type { PartnerStoreDetailDto, PermissionDto } from '../../lib/types';
import { CopyIcon } from '../CopyLink';
import { useFormWork } from '../platform/use-form-work';
import { Copied, Facts } from './Facts';

export function DeveloperStore({ orgId, store, country, words, canAsk }: {
  readonly orgId: string;
  readonly store: PartnerStoreDetailDto;
  /** In the reader's language, named by the server so that both drawings agree. */
  readonly country: string | null;
  readonly words: readonly PermissionDto[];
  /** Members may look; asking and giving up is an admin's call. */
  readonly canAsk: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useFormWork(setError);
  const waiting = store.status === 'pending';
  const mayLeave = canAsk && !store.createdByPartner && store.status !== 'revoked';
  const leave = t(waiting ? 'developer.store.withdraw' : 'developer.store.leave');
  const day = (at: string) => formatMerchantDate(at, locale, { timeZone: 'UTC' }) ?? '';
  const given = words.filter(({ key }) => store.permissions.includes(key));

  const goAway = () =>
    work(async () => {
      setError(null);
      const result = await attempt(() => leaveClientStore(orgId, store.storeId));
      if (!result.ok) {
        setError(t(result.reason ?? 'state.actionFailed', result.params));
        return;
      }
      toast(t(waiting ? 'developer.store.withdrawn' : 'developer.store.left'));
      router.push(developerPaths.stores(orgId));
      router.refresh();
    });

  return (
    <Page
      fullWidth
      title={store.name}
      backAction={{ content: t('nav.developer.stores'), url: developerPaths.stores(orgId) }}
      secondaryActions={mayLeave ? [{ content: leave, onAction: () => { setError(null); setLeaving(true); } }] : undefined}
      primaryAction={
        store.mayEnter
          ? { content: t('developer.store.login'), onAction: () => router.push(developerPaths.storeLogin(orgId, store.storeId)) }
          : undefined
      }
    >
      <div className="dfd-column">
        <BlockStack gap="400">
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">{store.name}</Text>
              <Facts
                rows={[
                  [t('developer.store.address'), <Link key="a" url={store.address} external>{store.address.replace(/^https?:\/\//, '')}</Link>],
                  [t('partnerStores.column.type'), t(store.createdByPartner ? 'partnerStores.type.dev' : 'partnerStores.type.client')],
                  ...(country ? [[t('developer.store.country'), country] as const] : []),
                  [t('developer.store.id'), <Copied key="id" value={store.storeId} label={t('developer.store.id.copy')} />],
                ]}
              />
            </BlockStack>
          </Card>

          {store.createdByPartner ? (
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('developer.store.contact')}</Text>
                <Facts
                  rows={[
                    ...(store.email ? [[t('developer.store.email'), (
                      <span className="dfd-copy" key="m">
                        <a href={mailto(store.email)}>{store.email}</a>
                        <CopyIcon value={store.email} label={t('developer.store.email.copy')} />
                      </span>
                    )] as const] : []),
                    ...(store.createdAt ? [[t('developer.store.created'), day(store.createdAt)] as const] : []),
                  ]}
                />
              </BlockStack>
            </Card>
          ) : (
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('partnerStores.column.access')}</Text>
                <div>
                  <Badge tone={store.status === 'active' && store.confirmed ? 'success' : 'attention'}>
                    {t(store.status === 'active' && !store.confirmed ? 'partnerStores.status.notUsable' : `partnerStores.status.${store.status}`)}
                  </Badge>
                </div>
                <Text as="p" tone="subdued">
                  {t(`developer.store.access.${store.status === 'active' && !store.confirmed ? 'again' : store.status}`, {
                    when: day(store.decidedAt ?? store.requestedAt),
                  })}
                </Text>
                {given.length > 0 && store.status !== 'revoked' ? (
                  <>
                    <Text as="h3" variant="headingSm">
                      {t(waiting ? 'developer.store.asked' : 'developer.store.given')}
                    </Text>
                    <ul className="dfd-list">{given.map((entry) => <li key={entry.key}>{permissionLabel(t, entry)}</li>)}</ul>
                  </>
                ) : null}
              </BlockStack>
            </Card>
          )}

          {store.createdByPartner || (store.status === 'active' && store.confirmed) ? (
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('developer.store.apps', { store: store.name })}</Text>
                {store.apps.length === 0 ? (
                  <Text as="p" tone="subdued">{t('developer.store.apps.none')}</Text>
                ) : store.apps.map(({ id, name }) => (
                  <Text as="p" key={id}><Link url={developerPaths.app(orgId, id)}>{name}</Link></Text>
                ))}
              </BlockStack>
            </Card>
          ) : null}
        </BlockStack>
      </div>

      <Modal
        open={leaving}
        destructive
        title={leave}
        onClose={() => { if (!pending) setLeaving(false); }}
        secondaryAction={{ content: t('partnerStores.dev.cancel'), disabled: pending, onAction: () => setLeaving(false) }}
        primaryAction={{ content: leave, loading: pending, onAction: goAway }}
      >
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          <Text as="p">{t(waiting ? 'developer.store.withdraw.body' : 'developer.store.leave.body')}</Text>
        </BlockStack>
      </Modal>
    </Page>
  );
}
