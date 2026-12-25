'use client';

/**
 * Web · components/platform/PlatformStoreDetail.tsx
 * One store as an operator needs it: whose it is, where it answers, what it can
 * use and who said so, and everything an operator has done to it.
 *
 * Three things change here: the suspension, whether this store is on the list of
 * a module released to selected stores, and the security rules its organization
 * may have shut itself out with. Everything else is read-only.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge, Banner, BlockStack, DetailScreen, InlineStack, Text, enumLabel, useTranslate,
} from '@deservefirst/ui';

import type { PlatformStoreDetailDto } from '../../lib/platform-tenancy';
import { LiftRulesDialog } from './LiftRulesDialog';
import { STORE_TONE } from './PlatformStores';
import { StoreModules } from './StoreModules';
import { SuspensionDialog } from './SuspensionDialog';

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <BlockStack gap="100">
      <Text as="span" tone="subdued" variant="bodySm">{label}</Text>
      <Text as="span">{children}</Text>
    </BlockStack>
  );
}

export function PlatformStoreDetail({
  store,
  canManage,
  canRelease,
}: {
  store: PlatformStoreDetailDto;
  canManage: boolean;
  /** Releasing modules is its own permission, apart from managing stores. */
  canRelease: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lifting, setLifting] = useState(false);

  const suspended = store.status === 'paused';
  const latest = store.history[0];

  return (
    <>
      <DetailScreen
        title={store.name}
        subtitle={store.handle}
        backAction={{ onAction: () => router.push('/platform/stores') }}
        // Nothing here is a form; the save bar never appears.
        dirty={false}
        onSave={() => {}}
        onDiscard={() => {}}
        secondaryActions={[
          ...(canManage && store.organizationRules
            ? [{ label: t('platform.rules.lift'), onAction: () => setLifting(true) }]
            : []),
          ...(canManage && store.status !== 'closed'
            ? [{
                label: suspended ? t('platform.reactivate') : t('platform.suspend'),
                destructive: !suspended,
                onAction: () => setOpen(true),
              }]
            : []),
        ]}
        slotContent={{
          header: suspended ? (
            <Banner tone="critical" title={t('platform.stores.suspendedBanner')}>
              <Text as="p">{latest?.reason ?? t('platform.stores.noReason')}</Text>
            </Banner>
          ) : null,
        }}
        sections={[
          {
            id: 'modules',
            title: t('platform.stores.modules'),
            content: (
              <StoreModules
                storeId={store.id}
                storeName={store.name}
                modules={store.modules}
                canRelease={canRelease}
              />
            ),
          },
          {
            id: 'history',
            title: t('platform.stores.history'),
            content:
              store.history.length === 0 ? (
                <Text as="p" tone="subdued">{t('platform.stores.history.empty')}</Text>
              ) : (
                <BlockStack gap="300">
                  {store.history.map((entry) => (
                    <BlockStack gap="100" key={entry.id}>
                      <Text as="p" fontWeight="medium">{enumLabel(t, 'platform.action', entry.action)}</Text>
                      <Text as="p">{entry.reason}</Text>
                      <Text as="p" tone="subdued" variant="bodySm">
                        {t('platform.stores.history.by', { actor: entry.actorLabel, at: entry.at })}
                      </Text>
                    </BlockStack>
                  ))}
                </BlockStack>
              ),
          },
          {
            id: 'summary',
            title: t('platform.stores.summary'),
            placement: 'aside',
            content: (
              <BlockStack gap="300">
                <div>
                  <Badge tone={STORE_TONE[store.status]}>
                    {enumLabel(t, 'platform.storeStatus', store.status)}
                  </Badge>
                </div>
                <Fact label={t('platform.column.organization')}>{store.organizationName ?? '—'}</Fact>
                <Fact label={t('platform.rules')}>
                  {t(store.organizationRules ? 'platform.rules.on' : 'platform.rules.none')}
                </Fact>
                <Fact label={t('platform.stores.owner')}>
                  {store.owner
                    ? [store.owner.name, store.owner.email].filter(Boolean).join(' · ')
                    : t('platform.stores.noOwner')}
                </Fact>
                <Fact label={t('platform.stores.plan')}>{store.plan ?? t('platform.stores.noPlan')}</Fact>
                <Fact label={t('platform.column.created')}>{store.createdAt}</Fact>
              </BlockStack>
            ),
          },
          {
            id: 'domains',
            title: t('platform.stores.domains'),
            placement: 'aside',
            content:
              store.domains.length === 0 ? (
                <Text as="p" tone="subdued">{t('platform.stores.noDomains')}</Text>
              ) : (
                <BlockStack gap="200">
                  {store.domains.map((entry) => (
                    <InlineStack gap="200" key={entry.host}>
                      <Text as="span">{entry.host}</Text>
                      {entry.role === 'primary' ? <Badge tone="info">{t('platform.domain.primary')}</Badge> : null}
                      <Badge tone={entry.status === 'verified' ? 'success' : undefined}>
                        {enumLabel(t, 'platform.domainStatus', entry.status)}
                      </Badge>
                    </InlineStack>
                  ))}
                </BlockStack>
              ),
          },
        ]}
      />
      {lifting ? (
        <LiftRulesDialog storeId={store.id} organization={store.organizationName ?? store.name} onClose={() => setLifting(false)} />
      ) : null}
      {open ? (
        <SuspensionDialog
          target={{ subject: 'stores', id: store.id, name: store.name, suspend: !suspended }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
