'use client';

/**
 * Web · components/PlatformModules.tsx
 * Every module on the platform, and who each one is released to.
 *
 * A list that decides nothing. Changing a release happens on the module's own
 * page, where the stores and the other modules it affects can be read first; a
 * switch in a row is one stray press away from every store.
 *
 * The search and the state filter live in the URL, so coming back from a module
 * returns to the list the operator was working through.
 * Layer: web.
 */

import { useState } from 'react';

import {
  Banner,
  BlockStack,
  Card,
  EmptySearchResult,
  InlineGrid,
  InlineStack,
  Link,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';

import { filterModules, isReleaseState, RELEASE_STATES } from '../lib/module-release';
import type { ModuleReleaseState, PlatformModuleStateDto } from '../lib/types';
import { ReleaseStateBadge } from './platform/ReleaseStateBadge';

export function PlatformModules({
  modules,
  initialQuery,
  initialState,
}: {
  readonly modules: readonly PlatformModuleStateDto[];
  readonly initialQuery: string;
  readonly initialState: ModuleReleaseState | null;
}) {
  const t = useTranslate();
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState(initialState);

  const show = (nextQuery: string, nextState: ModuleReleaseState | null) => {
    setQuery(nextQuery);
    setState(nextState);
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set('query', nextQuery.trim());
    if (nextState) params.set('state', nextState);
    const search = params.toString();
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
  };

  const labels = new Map(modules.map((module) => [module.moduleId, module.label]));
  const shown = filterModules(modules, query, state);

  return (
    <Page title={t('page.modules')} subtitle={t('platform.modules.subtitle')}>
      <BlockStack gap="400">
        <Banner tone="warning" title={t('banner.platform.everyStore')}>
          <Text as="p">{t('platform.modules.warning')}</Text>
        </Banner>

        <Card>
          <BlockStack gap="400">
            <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
              <TextField
                label={t('platform.modules.search')}
                type="search"
                autoComplete="off"
                value={query}
                onChange={(value) => show(value, state)}
              />
              <Select
                label={t('platform.modules.filter')}
                value={state ?? ''}
                options={[
                  { value: '', label: t('platform.modules.filter.all') },
                  ...RELEASE_STATES.map((value) => ({
                    value,
                    label: t(`platform.modules.state.${value}`),
                  })),
                ]}
                onChange={(value) => show(query, isReleaseState(value) ? value : null)}
              />
            </InlineGrid>

            <div role="status">
              <Text as="p" tone="subdued" variant="bodySm">
                {t('platform.modules.count', { shown: shown.length, total: modules.length })}
              </Text>
            </div>

            {shown.length === 0 ? (
              <EmptySearchResult
                title={t('platform.modules.none')}
                description={modules.length > 0 ? t('platform.modules.none.help') : undefined}
              />
            ) : (
              <ul className="df-oprows" aria-label={t('page.modules')}>
                {shown.map((module) => (
                  <li key={module.moduleId}>
                    <ModuleRow module={module} labels={labels} />
                  </li>
                ))}
              </ul>
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}

function ModuleRow({
  module,
  labels,
}: {
  readonly module: PlatformModuleStateDto;
  readonly labels: ReadonlyMap<string, string>;
}) {
  const t = useTranslate();
  const names = (ids: readonly string[]) => ids.map((id) => labels.get(id) ?? id).join(', ');
  const reason = module.reason ?? module.disabledReason;

  return (
    <div className="df-oprow">
      <BlockStack gap="100">
        <Text as="h2" variant="headingSm">
          <Link url={`/platform/modules/${encodeURIComponent(module.moduleId)}`}>
            {module.label}
          </Link>
        </Text>
        {module.description ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {module.description}
          </Text>
        ) : null}
        {module.dependsOn.length > 0 ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('platform.modules.needs', { names: names(module.dependsOn) })}
          </Text>
        ) : null}
        {module.requiredBy.length > 0 ? (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('platform.modules.neededBy', { names: names(module.requiredBy) })}
          </Text>
        ) : null}
        {module.releaseState === 'off' && module.decided && reason ? (
          <Text as="p" tone="critical" variant="bodySm">
            {t('platform.modules.offBecause', { reason })}
          </Text>
        ) : null}
        {module.switchable ? null : (
          <Text as="p" tone="subdued" variant="bodySm">
            {t('platform.modules.fixed')} {reason ?? t('platform.modules.fixed.noReason')}
          </Text>
        )}
      </BlockStack>
      <InlineStack gap="200">
        <Text as="span" tone="subdued" variant="bodySm">
          {reachText(t, module)}
        </Text>
        <ReleaseStateBadge state={module.releaseState} decided={module.decided} />
      </InlineStack>
    </div>
  );
}

/**
 * How many stores have the module.
 *
 * `storeCount` is the length of its LIST, which is kept in every state and only
 * decides anything in `selected`. Printed as it arrives, a public module would
 * say "0 stores" while every store was using it.
 */
export function reachText(t: ReturnType<typeof useTranslate>, module: PlatformModuleStateDto): string {
  if (module.releaseState === 'selected' && module.storeCount === 0) {
    return t('platform.modules.reach.off');
  }
  if (module.releaseState !== 'selected') return t(`platform.modules.reach.${module.releaseState}`);
  return module.storeCount === 1
    ? t('platform.modules.stores.one')
    : t('platform.modules.stores.many', { count: module.storeCount });
}
