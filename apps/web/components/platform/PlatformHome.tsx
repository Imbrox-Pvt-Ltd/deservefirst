'use client';

/**
 * Web · components/platform/PlatformHome.tsx
 * Where an operator starts: what is released right now, and where to go.
 *
 * The three counts link to the list already filtered, because a number somebody
 * wants to act on should lead to the things it counted. The rest of the page
 * still opens when they cannot be read — but says so, rather than showing zeros.
 * Layer: web.
 */

import { BlockStack, Card, InlineGrid, Link, Page, Text, useTranslate } from '@deservefirst/ui';

import type { ReleaseFailure } from '../../app/actions/platform-modules';
import { RELEASE_STATES } from '../../lib/module-release';
import { OPERATOR_DESTINATIONS } from '../../lib/operator-nav';
import type { PlatformModuleStateDto } from '../../lib/types';
import { LoadErrorBanner } from './PlatformLoadError';

export function PlatformHome({
  modules,
  error,
}: {
  readonly modules: readonly PlatformModuleStateDto[] | null;
  readonly error: ReleaseFailure | null;
}) {
  const t = useTranslate();

  return (
    <Page title={t('platform.home.title')} subtitle={t('platform.home.subtitle')}>
      <BlockStack gap="400">
        {error ? <LoadErrorBanner resourceKey="platform.resource.modules" error={error} /> : null}
        {modules ? (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                {t('platform.home.releases')}
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                {RELEASE_STATES.map((state) => (
                  <Link key={state} url={`/platform/modules?state=${state}`}>
                    {t('platform.home.count', {
                      state: t(`platform.modules.state.${state}`),
                      count: modules.filter((module) => module.releaseState === state).length,
                    })}
                  </Link>
                ))}
              </InlineGrid>
            </BlockStack>
          </Card>
        ) : null}
        <InlineGrid columns={{ xs: 1, md: 2 }} gap="400">
          {OPERATOR_DESTINATIONS.map((destination) => (
            <Card key={destination.id}>
              <BlockStack gap="100">
                <Text as="h2" variant="headingMd">
                  <Link url={destination.path}>{t(destination.labelKey)}</Link>
                </Text>
                <Text as="p" tone="subdued">
                  {t(destination.helpKey)}
                </Text>
              </BlockStack>
            </Card>
          ))}
        </InlineGrid>
      </BlockStack>
    </Page>
  );
}
