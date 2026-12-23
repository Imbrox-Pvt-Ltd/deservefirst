'use client';

/**
 * Web · components/platform/PlatformSearch.tsx
 * What the operator's top-bar search found: modules, and stores.
 *
 * Two lists because they come from two places and fail separately. A store
 * search that is down must not hide the module somebody is trying to turn off.
 * Layer: web.
 */

import {
  BlockStack,
  Card,
  InlineStack,
  Link,
  Page,
  Text,
  useTranslate,
} from '@deservefirst/ui';

import type { ReleaseFailure, StorePageResult } from '../../app/actions/platform-modules';
import type { PlatformModuleStateDto } from '../../lib/types';
import { LoadErrorBanner } from './PlatformLoadError';
import { ReleaseStateBadge } from './ReleaseStateBadge';

export type ModuleMatches =
  | { readonly ok: true; readonly modules: readonly PlatformModuleStateDto[] }
  | { readonly ok: false; readonly error: ReleaseFailure };

export function PlatformSearch({
  query,
  found,
}: {
  readonly query: string;
  /** Null before anything has been searched for. */
  readonly found: { readonly modules: ModuleMatches; readonly stores: StorePageResult } | null;
}) {
  const t = useTranslate();

  if (!found) {
    return (
      <Page title={t('platform.search.title')}>
        <Text as="p">{t('platform.search.prompt')}</Text>
      </Page>
    );
  }

  const { modules, stores } = found;
  const none = <Text tone="subdued">{t('platform.search.none', { query })}</Text>;

  return (
    <Page title={t('platform.search.title')} subtitle={t('platform.search.for', { query })}>
      <BlockStack gap="400">
        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              {t('page.modules')}
            </Text>
            {!modules.ok ? (
              <LoadErrorBanner resourceKey="platform.resource.modules" error={modules.error} />
            ) : modules.modules.length === 0 ? (
              none
            ) : (
              <ul className="df-oprows" aria-label={t('page.modules')}>
                {modules.modules.map((module) => (
                  <li key={module.moduleId}>
                    <InlineStack align="space-between" gap="200">
                      <Link url={`/platform/modules/${encodeURIComponent(module.moduleId)}`}>
                        {module.label}
                      </Link>
                      <ReleaseStateBadge state={module.releaseState} decided={module.decided} />
                    </InlineStack>
                  </li>
                ))}
              </ul>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              {t('platform.nav.stores')}
            </Text>
            {!stores.ok ? (
              <LoadErrorBanner resourceKey="platform.resource.stores" error={stores.error} />
            ) : stores.stores.length === 0 ? (
              none
            ) : (
              <ul className="df-oprows" aria-label={t('platform.nav.stores')}>
                {stores.stores.map((store) => (
                  <li key={store.storeId}>
                    <BlockStack>
                      <Link url={`/platform/stores/${encodeURIComponent(store.storeId)}`}>
                        {store.name}
                      </Link>
                      <Text tone="subdued" variant="bodySm" breakWord>
                        {[store.handle, store.organizationName].filter(Boolean).join(' · ')}
                      </Text>
                    </BlockStack>
                  </li>
                ))}
              </ul>
            )}
            {stores.ok && stores.after ? (
              <Link url={`/platform/stores?query=${encodeURIComponent(query)}`}>
                {t('platform.search.allStores')}
              </Link>
            ) : null}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
