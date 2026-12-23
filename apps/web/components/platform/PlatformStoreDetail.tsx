'use client';

/**
 * Web · components/platform/PlatformStoreDetail.tsx
 * One store as an operator needs it: whose it is, where it answers, what it can
 * use and who said so, and everything an operator has done to it.
 *
 * Read-only apart from the suspension. Module switches belong to the modules
 * screen, and a second place to flip them would be a second answer.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  Badge, Banner, BlockStack, DetailScreen, IndexTable, InlineStack, Text, enumLabel, useTranslate,
} from '@deservefirst/ui';

import type { PlatformStoreDetailDto } from '../../lib/platform-tenancy';
import { STORE_TONE } from './PlatformStores';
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
}: {
  store: PlatformStoreDetailDto;
  canManage: boolean;
}) {
  const t = useTranslate();
  const router = useRouter();
  const [open, setOpen] = useState(false);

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
        secondaryActions={
          canManage && store.status !== 'closed'
            ? [{
                label: suspended ? t('platform.reactivate') : t('platform.suspend'),
                destructive: !suspended,
                onAction: () => setOpen(true),
              }]
            : []
        }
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
              <IndexTable
                resourceName={{ singular: t('platform.column.module'), plural: t('platform.stores.modules') }}
                itemCount={store.modules.length}
                selectable={false}
                headings={[
                  { title: t('platform.column.module') },
                  { title: t('platform.column.availability') },
                  { title: t('platform.column.decidedBy') },
                ]}
              >
                {store.modules.map((entry, index) => (
                  <IndexTable.Row id={entry.moduleId} key={entry.moduleId} position={index}>
                    <IndexTable.Cell>{entry.label}</IndexTable.Cell>
                    <IndexTable.Cell>
                      <Badge tone={entry.available ? 'success' : undefined}>
                        {entry.available ? t('platform.module.on') : t('platform.module.off')}
                      </Badge>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Text as="p">{enumLabel(t, 'platform.decidedBy', entry.decidedBy)}</Text>
                      {/* Only an operator's own words; the store's switch records none. */}
                      {!entry.available && entry.decidedBy === 'platform' && entry.reason ? (
                        <Text as="p" tone="subdued" variant="bodySm">{entry.reason}</Text>
                      ) : null}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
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
      {open ? (
        <SuspensionDialog
          target={{ subject: 'stores', id: store.id, name: store.name, suspend: !suspended }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
